# SmartFlow

**Queues made quiet.** A multi-tenant digital queue management platform for banks, clinics, and service centers: customers join from a link or QR code, staff run counters from a live desk, administrators watch queues and analytics, and a TV display announces the next numbers.

Built as a real application against a live API — no mocked dashboards, no timer-driven fake realtime.

---

## Surfaces

| Surface | Route | Who uses it |
| --- | --- | --- |
| Marketing site | `/` | Prospective organizations |
| Customer portal | `/q/:slug` | Walk-in / remote customers |
| Digital ticket | `/t/:token` | Anonymous tracking link (also `/tickets` for locally saved tickets) |
| Public display | `/display/:slug` | Waiting-room TV, optional spoken announcements |
| Staff desk | `/staff` | Counter staff: call, recall, start, complete, skip, transfer |
| Staff history | `/staff/history` | Daily served / no-show / service-time review |
| Admin dashboard | `/admin/dashboard` | Live operations overview |
| Admin modules | `/admin/live-queues`, `/admin/services`, `/admin/counters`, `/admin/employees`, `/admin/analytics`, `/admin/settings` | Owner / admin |
| Profile | `/profile` | Name, password, memberships, sign out |

All four operational surfaces share one queue engine and one realtime hub.

## Stack

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS 4, Radix primitives + shadcn-style components, TanStack Query, React Router 7, Recharts, Lucide, sonner, `qrcode.react`.
- **Backend:** Python, FastAPI, Pydantic 2, SQLAlchemy 2 (async), Alembic, PyJWT, scrypt password hashing, WebSockets.
- **Data:** PostgreSQL 16 in production; SQLite (`aiosqlite`, WAL) for local development and tests.
- **Delivery:** Docker Compose — Postgres + API (Alembic migrations on boot) + nginx-served SPA that proxies `/api` and `/ws`.

## Repository layout

```
backend/
  app/
    main.py            FastAPI app, security headers, origin guard, rate limits, SPA fallback
    config.py          pydantic-settings configuration
    models.py          Organizations, users, memberships, services, counters, tickets, events, audit
    security.py        scrypt hashing, JWT issuing/verification
    realtime.py        WebSocket connection hub (org / display / ticket channels)
    routers/           auth, orgs, services, counters, employees, staff, public, ws
    services/
      queue.py         ticket issuance, locking, call-next, transitions, ETA, broadcasts
      analytics.py     dashboard, analytics, counter performance, trends (org timezone)
    seed.py            deterministic demo organization (opt-in)
  alembic/             0001_initial migration (SQLAlchemy metadata based)
  tests/               auth, queue lifecycle, concurrency, analytics, realtime
  Dockerfile
frontend/
  src/pages/           landing, auth, customer, display, staff, admin, profile
  src/components/      app shell, UI primitives, error boundary, charts
  src/lib/             typed API client, types, formatting, timezones
  nginx.conf           static hosting + API/WS reverse proxy
  Dockerfile
docker-compose.yml
.env.example
```

## Local development

Prerequisites: Python 3.11+ (3.12 recommended), Node 20+, npm.

### 1. Backend

```bash
cd backend
python -m venv .venv
# Windows
.venv/Scripts/activate
# macOS / Linux
# source .venv/bin/activate
pip install -r requirements.txt
```

Create `backend/.env` (the API reads `.env` from its working directory):

```dotenv
ENV=development
DATABASE_URL=sqlite+aiosqlite:///./smartflow.db
ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
SEED_DEMO=true
```

`SEED_DEMO=true` loads a deterministic demo organization only if the database has no organizations. You can also seed explicitly:

```bash
.venv/Scripts/python.exe -m app.seed
```

Run the API:

```bash
.venv/Scripts/python.exe -m uvicorn app.main:app --reload --port 8000
```

- API docs: http://localhost:8000/docs
- Health: http://localhost:8000/api/health

Demo accounts created by the seed:

| Role | Email | Password |
| --- | --- | --- |
| Owner / admin | `admin@smartflow.demo` | `SmartFlow!2026` |
| Staff | `staff@smartflow.demo` | `StaffFlow!2026` |

These credentials exist **only** for the opt-in demo seed. Delete the seed or rotate the passwords before exposing any deployment.

### 2. Frontend

```bash
cd frontend
npm ci
npm run dev
```

Open http://localhost:5173. Vite proxies `/api` and `/ws` to port 8000. To point at another API host, adjust the Vite proxy config.

### 3. Tests and checks

```bash
# backend (SQLite test database, realtime + concurrency included)
cd backend
.venv/Scripts/python.exe -m pytest -q

# frontend
cd frontend
npm run typecheck
npm run build
```

### 4. Migrations

Alembic is the schema authority for production. From `backend/`:

```bash
alembic upgrade head
alembic revision --autogenerate -m "describe change"
```

`alembic/env.py` reuses the app's `DATABASE_URL` and converts async driver URLs to their sync equivalents for migration runs. Development may still auto-create tables (`AUTO_CREATE_TABLES=true`, default in development), but production sets `auto_create_tables=False` and the API container runs `alembic upgrade head` before starting.

## Production deployment (Docker Compose)

```bash
cp .env.example .env
# Edit .env: set SECRET_KEY (openssl rand -hex 32) and POSTGRES_PASSWORD
docker compose up -d --build
```

Open http://localhost:8080. What happens:

1. `db` starts PostgreSQL 16 and passes its health check.
2. `api` builds the backend image, waits for Postgres, runs pending Alembic migrations, then starts uvicorn (non-root user, proxy headers enabled).
3. `web` builds the Vite SPA and serves it through nginx; `/api/` and `/ws/` are proxied to the API with WebSocket upgrade headers, and `/docs` + `/openapi.json` remain reachable.

The compose file refuses to start without `SECRET_KEY` and `POSTGRES_PASSWORD`. Set `SEED_DEMO=true` for an investor demo database, `COOKIE_SECURE=true` (default) when served over HTTPS, and `PUBLIC_ORIGIN` to the external origin.

### TLS

The bundled nginx terminates plain HTTP. For a real deployment, place it behind a TLS-terminating reverse proxy or load balancer (Caddy, Traefik, nginx, ALB) and set:

- `PUBLIC_ORIGIN=https://queues.example.com`
- `COOKIE_SECURE=true`

Browsers only deliver `Secure` cookies over HTTPS (with a localhost exception), so set `COOKIE_SECURE=false` only for a temporary plain-HTTP LAN demo.

## Configuration

| Variable | Default | Notes |
| --- | --- | --- |
| `ENV` | `development` | `production` enforces secure defaults and rejects the placeholder secret |
| `SECRET_KEY` | dev-only value | JWT signing key; **must** be strong in production |
| `DATABASE_URL` | `sqlite+aiosqlite:///./smartflow.db` | Use `postgresql+psycopg://…` in production |
| `ACCESS_TOKEN_MINUTES` | `30` | Access cookie lifetime |
| `REFRESH_TOKEN_DAYS` | `7` | Refresh cookie lifetime |
| `COOKIE_SECURE` | `false` (dev) / `true` (prod) | Secure cookie flag |
| `ALLOWED_ORIGINS` | localhost Vite origins | CSV or JSON list for CORS / origin guard |
| `FRONTEND_DIST` | `../frontend/dist` | Optional SPA build served directly by FastAPI |
| `AUTO_CREATE_TABLES` | `true` | Ignored (forced off) in production |
| `SEED_DEMO` | `false` | Insert demo org when the database is empty |

Unset values in `docker-compose.yml` are supplied from the root `.env`.

## How the queue works

**Ticket issuance**

- Numbers are per organization + service + service-day, formatted as `PREFIX###` (e.g. `B014`), generated from a `ticket_sequences` row inside the same transaction as the ticket.
- A unique constraint on `(org_id, service_id, service_day, number)` makes duplicates impossible even under a race.
- Each ticket gets an unguessable `tracking_token`; that token is the only credential needed for the public ticket view.
- Priority ordering: emergency → priority → normal, then FIFO by creation time.
- Public clients cannot choose emergency priority; priority tickets are accepted only when both the organization setting and the service flag allow them, and emergency is staff-only.

**Concurrency and locking**

- PostgreSQL path: row-level locks with `FOR UPDATE SKIP LOCKED`; call-next locks the counter, verifies it has no active ticket, then locks the next waiting ticket, so two counters cannot receive the same one and one counter cannot hold two active tickets.
- SQLite path: an in-process serialized mutation lock plus WAL and a 30s busy timeout. This keeps local development and the concurrency test correct without Postgres.
- All mutations run in transactions; status changes append `ticket_events` and an `audit_logs` entry in the same commit.

**Lifecycle**

```
waiting ──call──▶ called ──start──▶ serving ──complete──▶ completed
   │                │  ▲                │
   │                │  └── recall ──────┘
   ├── cancel ──▶ cancelled
   ├── skip / no-show ──▶ no_show
   └── transfer ──▶ waiting (new service, new number)
```

Invalid transitions are rejected with a 409 and a human-readable reason. Skip and cancel require an audit reason where applicable. Completed/cancelled/no-show tickets are terminal.

**ETA and alerts**

- Estimated wait = tickets ahead × average service duration for that service, computed from completed tickets in the configurable history window (default 30 days), falling back to the service's configured average.
- "Almost your turn" fires at the configurable threshold (default 2 ahead).
- Queue-length alerts create in-app notifications for the org when waiting tickets exceed the threshold (default 15), throttled per hour.
- The customer ticket page, staff desk, admin live queues, and display screen all receive pushed updates. Reconnecting clients re-fetch over REST; there is no polling-driven illusion of liveness.

**Realtime channels**

- `/ws/org/{slug}` — staff/admin live queues, metrics, notifications
- `/ws/ticket/{token}` — one customer ticket
- `/ws/display/{slug}` — display board payloads (recent calls, waiting counts)
- Anonymous sockets are limited to public channels and filtered payloads. Display announcements are triggered by actual new calls, not artificial timers.

## API overview

Base prefix `/api`.

| Area | Endpoints |
| --- | --- |
| Auth | `POST /auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`; `GET/PATCH /auth/me`; `POST /auth/change-password` |
| Public | `GET /public/orgs/{slug}`, `POST /public/orgs/{slug}/tickets`, `GET /public/tickets/{token}`, `POST /public/tickets/{token}/cancel`, `GET /public/orgs/{slug}/display` |
| Organization | `GET/PATCH /orgs/{slug}`; `GET/PUT /orgs/{slug}/settings`; `PUT /orgs/{slug}/operating-hours`; `GET /orgs/{slug}/dashboard`, `/analytics`, `/audit`, `/notifications`; read/read-all notification actions |
| Services | `GET/POST /orgs/{slug}/services`; `PATCH/DELETE /orgs/{slug}/services/{id}` |
| Counters | `GET/POST /orgs/{slug}/counters`; `PATCH/DELETE /orgs/{slug}/counters/{id}` |
| Employees | `GET/POST /orgs/{slug}/employees`; `PATCH /orgs/{slug}/employees/{user_id}` |
| Staff | `GET /orgs/{slug}/staff/state`; `POST .../staff/call-next`; `POST .../staff/tickets/{id}/recall|start|complete|skip|cancel|transfer`; `GET .../staff/history?day=YYYY-MM-DD` |
| System | `GET /health`, `GET /system/status`; interactive docs at `/docs` |

Validation is Pydantic-based. Every org-scoped route resolves membership and role before touching data; staff endpoints additionally require an assignment to the counter being operated.

## Security

- **Passwords:** scrypt with per-password salt; constant-time verification.
- **Sessions:** short-lived JWT access token + refresh token in `HttpOnly`, `SameSite=Lax` cookies (Secure in production). Logout clears both.
- **RBAC:** `owner`, `admin`, `staff`. Owners manage the organization and roles; staff only operate assigned counters; public callers never see other tenants.
- **Tenant isolation:** every query is scoped by `org_id` from the authenticated membership, never from client input.
- **CSRF:** cookie auth is paired with an origin guard on state-changing `/api` requests; CORS is restricted to configured origins with credentials.
- **Brute force:** per-IP rate limits on login, registration, password change, ticket creation, and public cancellation.
- **Headers:** nosniff, SAMEORIGIN, strict referrer policy, restrictive permissions policy, plus nginx equivalents.
- **Secrets:** none are committed. Production refuses to boot with the development secret; compose requires explicit secret/password values.
- **Audit:** privileged mutations (tickets, services, counters, employees, org settings, hours) record actor, entity, and metadata.
- **Input/serialization:** ORM parameterization throughout; ticket status and priority are validated against enums; public payloads expose only the fields a customer needs.

## Documented engineering decisions

These are deliberate choices, made where the specification allowed latitude. Each is implemented, not stubbed.

1. **Local SQLite, production PostgreSQL.** The build environment had no Docker or PostgreSQL, so local development and tests run on SQLite with WAL/foreign keys/busy timeout, while the shipped Compose stack uses PostgreSQL with psycopg 3. The queue engine has separate locking paths for both, and `tests/test_concurrency.py` exercises parallel issuance and call-next.
2. **Cookie-based sessions instead of bearer tokens in `localStorage`.** Prevents token theft via XSS and pairs with the origin guard. JWTs are still used, just delivered as `HttpOnly` cookies.
3. **scrypt instead of Argon2/bcrypt.** It is in the Python standard library, memory-hard, and avoids a native build dependency; parameters are stored in the hash string for future upgrades.
4. **Priority policy.** Public users may request normal or priority only when the service allows it; emergency is reserved for staff. This prevents self-declared emergency abuse at a real branch.
5. **ETA is historical, not simulated.** It derives from completed service durations in the org's configured window. Display boards only announce tickets that actually transitioned to `called`.
6. **Browser-native notifications and speech.** Customer browser notifications and display TTS use the Web Notifications API and `speechSynthesis`; there is no server push to closed browsers.
7. **SMS/email delivery is an explicit integration boundary.** Notifications are persisted in-app and pushed in realtime. No SMS/email provider credentials were supplied, so no third-party delivery is wired; a production integration would consume `notifications` rows (or a provider adapter behind the queue service). Nothing pretends messages were sent.
8. **Single-process realtime hub.** The WebSocket hub is in-process, which is correct for one API container and this deployment size. Scaling the API horizontally requires a shared pub/sub (e.g. Redis) to broadcast between instances; this is a known operational limit, not hidden.
9. **Production schema via Alembic.** `0001_initial` is generated from SQLAlchemy metadata, and the container migrates on boot. Development can auto-create for convenience, but production does not.
10. **Demo data is opt-in.** `SEED_DEMO` inserts deterministic historical tickets for investor demonstrations. Every screen still reads the real API and real database; no frontend code contains substitute data.

## Operational notes

- Open `/api/health` or `/api/system/status` for liveness and realtime connection counts; both are used by the container health checks.
- Back up the `postgres_data` volume. Sessions are stateless, so rotating `SECRET_KEY` invalidates refresh/access cookies and forces re-login.
- Serving over multiple API workers/containers requires the shared realtime bus noted above; a single uvicorn process is the supported topology here.
- The staff desk remembers the selected counter per user/org in browser storage.

## License

Proprietary — prepared for evaluation. No license is granted for redistribution.
