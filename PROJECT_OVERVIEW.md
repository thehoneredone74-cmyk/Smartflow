# SmartFlow — Project Overview

**Queues made quiet.** Multi-tenant digital queue management for banks, clinics and service floors.
One transactional queue engine powers four surfaces: customer portal, staff desk, admin console and a TV-ready public display.

---

## 1. What SmartFlow does

| Surface | Who it serves | What it does |
|---|---|---|
| **Customer portal** (`/q/<org>`) | Walk-in customers | Join via public link or QR — no account. Pick a service, get a numbered ticket, watch position / people-ahead / ETA update live. Private tracking link, browser alerts, QR re-open, printable ticket, self-cancel. |
| **Staff desk** (`/staff`) | Front-line staff | One-tap **Call next** (priority + FIFO), recall, start serving, complete, no-show with reason, transfer between services, counter selection, personal daily history. |
| **Admin console** (`/admin`) | Owners & admins | Live operational dashboard, service & counter design, employee/role management, opening hours & queue rules, analytics computed from real ticket history, branch QR/link sharing. |
| **Public display** (`/display/<org>`) | Waiting-room TV | Distance-readable now-serving board with recently-called numbers, counters, live clock, connection state, fullscreen mode and optional spoken announcements. |

**Platform guarantees**

- Multi-tenant isolation at the query layer — every record is organization-scoped.
- Role-based access (owner / admin / staff) with HttpOnly, SameSite session cookies + refresh tokens.
- Realtime over authenticated WebSockets (`/ws/org`, `/ws/ticket`, `/ws/display`) — sub-second propagation to every screen.
- Transactional queue engine: row-level locking, per-service daily sequences, atomic state transitions — no duplicate numbers, no double assignment.
- Full audit trail behind every staff action.
- ETAs blend the live queue ahead with each service's completed-service history.

## 2. Technology stack

| Layer | Technology |
|---|---|
| Frontend | React 19 · TypeScript 5.7 · Vite 6 · Tailwind CSS 4 (`@theme` design tokens) |
| UI system | Radix UI primitives · lucide-react icons · sonner toasts · Recharts 3 · qrcode.react |
| Typography | Inter Variable (UI) + Instrument Serif (editorial accents) + monospace ticket numbers |
| Data | TanStack Query (server state) · WebSocket hooks (live state) |
| Backend | FastAPI · SQLAlchemy (async) · Alembic migrations · Pydantic settings |
| Database | SQLite (development) · PostgreSQL 16 (Docker deployment) |
| Delivery | Docker Compose: `db` (postgres:16-alpine) → `api` (alembic upgrade + uvicorn) → `web` (nginx serving the SPA, proxying `/api` and `/ws` with upgrade headers) |

## 3. Design system — Navy · Cream · Coral

The redesign commits to a palette derived from the brand's own identity (the leaping deer mark):

- **Navy** (`#0a1322 → #41678f`) — primary brand identity. Sidebar, dark heroes, primary buttons, chart primary series, ticket heroes, landing field.
- **Cream** (`#f6f2e9` surface, `#fffdf7` warm white, `#e8e1d0` lines) — typography surfaces, cards, backgrounds. Replaces clinical gray with a warm, calm paper tone.
- **Coral** (`#ea5a38` family) — reserved for the moments that matter: *Call next*, *Join the queue*, *Start free*, active service selection, current-step indicator, notification badge, italic serif accent words ("…finally *quiet.*").

**Signature moves**

- The original leaping-deer logo was extracted from the brand artwork into navy / cream / coral assets (plus a navy-tile favicon) — identity preserved, palette adapted.
- Editorial serif italics (Instrument Serif) for hero accent words and the giant gradient footer wordmark on the landing page.
- Semantic tones retuned to sit inside the palette: emerald success, amber warning, crimson danger, plum and steel for chart variety (7 separable chart hues).
- Readability floor: no UI text below ~10.5 px; the TV display scales all secondary type with the viewport (`clamp(…, vw, …)`) so it reads from across a room.
- Warm shadows, coral focus rings, custom scrollbars, `prefers-reduced-motion` support, and a dedicated print stylesheet that turns the digital ticket into a clean paper slip.
- Mobile-first customer flow: services → join form → opening hours, with the join form sticky beside the list on desktop.

## 4. Verification performed

- `tsc --noEmit` — 0 errors · `vite build` — production build succeeds.
- Browser-tested against a **fresh seeded demo database** (existing databases untouched):
  - Customer: service select → join → live ticket (position, ETA, QR, tracking pill) on desktop **and** 390 px mobile.
  - Staff: login → call next → start serving → complete (served counter incremented live).
  - Admin: dashboard + analytics charts render with the new palette.
  - Display: live board, sound toggle on/off, state consistent with staff actions over WebSocket.
  - Print emulation: ticket prints as a white, navy-text slip with QR.
  - Mobile overflow audit: all pages fit 390 px; one landing glow overflow found and fixed.
  - Zero runtime/page errors observed (only expected anonymous-session 401s).

## 5. Running it

**Local demo (no Docker):**

```bash
# API (port 8000)
cd backend
DATABASE_URL="sqlite+aiosqlite:///./demo_presentation.db" SEED_DEMO=true \
  .venv312-fresh/Scripts/python -m uvicorn app.main:app --port 8000

# Web (port 5173, proxies /api and /ws)
cd frontend && npm run dev
```

**Docker deployment (prepared, one step pending):**

```bash
docker compose up -d --build   # requires Docker Desktop running
# → http://localhost:8080
```

`.env` is prepared (git-ignored) with freshly generated `SECRET_KEY` / `POSTGRES_PASSWORD`, `SEED_DEMO=true`, and `COOKIE_SECURE=false` for plain-HTTP local demo. Compose config validates. **Pending:** start Docker Desktop, then run the command above. For real hosting: set `PUBLIC_ORIGIN` to the HTTPS domain and `COOKIE_SECURE=true`.

**Demo accounts** (public seed values): `admin@smartflow.demo / SmartFlow!2026` · `staff@smartflow.demo / StaffFlow!2026` · customer demo at `/q/meridian-bank`.

## 6. Scope discipline

All authentication, authorization, queue logic, API contracts, WebSocket behavior, organization scoping and existing data were preserved — the transformation is presentation-layer only. No backend logic changes, no new features, no commits made.