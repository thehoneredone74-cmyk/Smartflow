from __future__ import annotations

import logging
import re
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from pathlib import Path
from urllib.parse import urlparse

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

from .config import settings
from .db import SessionLocal, init_db
from .realtime import hub
from .routers import auth, counters, employees, orgs, public, services, staff, ws
from .services.queue import QueueError

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logger = logging.getLogger("smartflow")


@asynccontextmanager
async def lifespan(app: FastAPI):
    if settings.auto_create_tables:
        await init_db()
    if settings.seed_demo:
        from .seed import seed_demo_if_empty

        await seed_demo_if_empty()
    logger.info("SmartFlow API ready (env=%s)", settings.env)
    yield


app = FastAPI(
    title="SmartFlow API",
    description="Digital queue management platform — queues made quiet.",
    version="1.0.0",
    lifespan=lifespan,
)


class SecurityHeadersMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def send_wrapper(message):
            if message["type"] == "http.response.start":
                headers = list(message.get("headers", []))
                present = {key.lower() for key, _ in headers}
                extras = {
                    b"x-content-type-options": b"nosniff",
                    b"x-frame-options": b"SAMEORIGIN",
                    b"referrer-policy": b"strict-origin-when-cross-origin",
                    b"permissions-policy": b"camera=(), microphone=(), geolocation=()",
                }
                for key, value in extras.items():
                    if key not in present:
                        headers.append((key, value))
                message["headers"] = headers
            await send(message)

        await self.app(scope, receive, send_wrapper)


class OriginGuardMiddleware:
    """Blocks cross-site state-changing requests (CSRF defense for cookie auth)."""

    def __init__(self, app):
        self.app = app
        self.allowed = {origin.rstrip("/") for origin in settings.allowed_origins}

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["method"] not in ("POST", "PUT", "PATCH", "DELETE"):
            await self.app(scope, receive, send)
            return
        path = scope.get("path", "")
        if not path.startswith("/api"):
            await self.app(scope, receive, send)
            return
        headers = {k.decode().lower(): v.decode() for k, v in scope.get("headers", [])}
        origin = headers.get("origin")
        if origin:
            origin = origin.rstrip("/")
            host = headers.get("host", "")
            parsed = urlparse(origin)
            same_host = parsed.netloc == host
            if not same_host and origin not in self.allowed:
                response = JSONResponse({"detail": "Cross-origin request rejected"}, status_code=403)
                await response(scope, receive, send)
                return
        await self.app(scope, receive, send)


class RateLimitMiddleware:
    RULES = [
        (re.compile(r"^/api/auth/login$"), "POST", 10, 60),
        (re.compile(r"^/api/auth/register$"), "POST", 5, 600),
        (re.compile(r"^/api/auth/change-password$"), "POST", 6, 60),
        (re.compile(r"^/api/public/orgs/[^/]+/tickets$"), "POST", 20, 60),
        (re.compile(r"^/api/public/tickets/[^/]+/cancel$"), "POST", 10, 60),
    ]

    def __init__(self, app):
        self.app = app
        self.hits: dict[str, deque] = defaultdict(deque)

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or settings.env == "test":
            await self.app(scope, receive, send)
            return
        path = scope.get("path", "")
        method = scope.get("method", "")
        rule = next((r for r in self.RULES if r[0].match(path) and r[1] == method), None)
        if rule is None:
            await self.app(scope, receive, send)
            return
        client = scope.get("client")
        ip = client[0] if client else "unknown"
        key = f"{ip}:{path}"
        now = time.monotonic()
        window = rule[3]
        bucket = self.hits[key]
        while bucket and now - bucket[0] > window:
            bucket.popleft()
        if len(bucket) >= rule[2]:
            response = JSONResponse(
                {"detail": "Too many requests. Please wait a moment and try again."},
                status_code=429,
                headers={"Retry-After": str(window)},
            )
            await response(scope, receive, send)
            return
        bucket.append(now)
        if len(self.hits) > 5000:
            for stale in [k for k, v in self.hits.items() if not v]:
                self.hits.pop(stale, None)
        await self.app(scope, receive, send)


app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(OriginGuardMiddleware)
app.add_middleware(RateLimitMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(orgs.router)
app.include_router(services.router)
app.include_router(counters.router)
app.include_router(employees.router)
app.include_router(staff.router)
app.include_router(public.router)
app.include_router(ws.router)


@app.exception_handler(QueueError)
async def queue_error_handler(_request: Request, exc: QueueError):
    return JSONResponse({"detail": exc.message}, status_code=exc.status_code)


@app.exception_handler(Exception)
async def unhandled_error_handler(_request: Request, exc: Exception):
    logger.exception("Unhandled error", exc_info=exc)
    return JSONResponse({"detail": "Something went wrong. Please try again."}, status_code=500)


@app.get("/api/health", tags=["System"])
async def health():
    async with SessionLocal() as session:
        await session.execute(text("SELECT 1"))
    return {
        "status": "ok",
        "app": settings.app_name,
        "env": settings.env,
        "database": "sqlite" if settings.database_is_sqlite else "postgresql",
        "connections": hub.counts(),
        "time": time.time(),
    }


@app.get("/api/system/status", tags=["System"])
async def system_status():
    async with SessionLocal() as session:
        await session.execute(text("SELECT 1"))
    return {"status": "operational", "database": "connected", "realtime": hub.counts()}


dist = Path(settings.frontend_dist).resolve()
if (dist / "index.html").exists():
    if (dist / "assets").exists():
        app.mount("/assets", StaticFiles(directory=dist / "assets"), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    async def spa_fallback(full_path: str):
        if full_path.startswith("api") or full_path.startswith("ws"):
            raise HTTPException(404, "Not found")
        candidate = (dist / full_path).resolve()
        if candidate.is_file() and candidate.is_relative_to(dist):
            return FileResponse(candidate)
        return FileResponse(dist / "index.html")
else:

    @app.get("/", include_in_schema=False)
    async def root():
        return {
            "app": "SmartFlow API",
            "docs": "/docs",
            "frontend": "Run the Vite dev server in frontend/ or build it to frontend/dist.",
        }
