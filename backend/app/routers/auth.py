from __future__ import annotations

import re
import uuid
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..config import settings
from ..db import get_session
from ..deps import current_user
from ..models import (
    ROLE_OWNER,
    Membership,
    OperatingHours,
    Organization,
    QueueConfiguration,
    User,
)
from ..schemas import (
    ChangePasswordRequest,
    LoginRequest,
    MeResponse,
    RegisterRequest,
    SimpleMessage,
)
from ..security import (
    ACCESS_COOKIE,
    REFRESH_COOKIE,
    access_expiry,
    create_token,
    decode_token,
    hash_password,
    refresh_expiry,
    verify_password,
)
from ..utils import utcnow

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


def _slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return slug[:56] or "organization"


def _set_session(response: Response, user_id: uuid.UUID) -> None:
    access = create_token(user_id, "access", access_expiry() - utcnow())
    refresh = create_token(user_id, "refresh", refresh_expiry() - utcnow())
    common = {"httponly": True, "samesite": "lax", "secure": settings.cookie_secure}
    response.set_cookie(
        ACCESS_COOKIE, access, max_age=settings.access_token_minutes * 60, path="/", **common
    )
    response.set_cookie(
        REFRESH_COOKIE,
        refresh,
        max_age=settings.refresh_token_days * 86400,
        path="/api/auth",
        **common,
    )


def _clear_session(response: Response) -> None:
    response.delete_cookie(ACCESS_COOKIE, path="/")
    response.delete_cookie(REFRESH_COOKIE, path="/api/auth")


async def _identity(session: AsyncSession, user: User) -> dict:
    memberships = (
        await session.execute(
            select(Membership).where(
                Membership.user_id == user.id, Membership.is_active.is_(True)
            )
        )
    ).scalars().all()
    orgs = []
    for membership in memberships:
        org = await session.get(Organization, membership.org_id)
        if org and org.is_active:
            orgs.append(
                {
                    "id": str(org.id),
                    "slug": org.slug,
                    "name": org.name,
                    "role": membership.role,
                }
            )
    return {
        "user": {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "is_active": user.is_active,
            "memberships": [
                {"org_id": m.org_id, "role": m.role, "is_active": m.is_active}
                for m in memberships
            ],
        },
        "organizations": orgs,
    }


@router.post("/register", status_code=201)
async def register(
    payload: RegisterRequest, response: Response, session: AsyncSession = Depends(get_session)
):
    try:
        ZoneInfo(payload.timezone)
    except Exception:
        raise HTTPException(400, "Unknown timezone")

    email = payload.email.lower().strip()
    existing = await session.execute(select(User).where(User.email == email))
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(409, "An account with this email already exists")

    base_slug = payload.slug or _slugify(payload.org_name)
    slug = base_slug
    for attempt in range(1, 30):
        found = await session.execute(select(Organization.id).where(Organization.slug == slug))
        if found.scalar_one_or_none() is None:
            break
        slug = f"{base_slug[:52]}-{attempt + 1}"
    else:
        raise HTTPException(409, "Could not allocate an organization link, try another name")

    org = Organization(
        slug=slug,
        name=payload.org_name.strip(),
        description="",
        contact_email=email,
        timezone=payload.timezone,
    )
    session.add(org)
    await session.flush()

    user = User(
        email=email,
        full_name=payload.admin_name.strip(),
        password_hash=hash_password(payload.password),
        last_login_at=utcnow(),
    )
    session.add(user)
    await session.flush()

    session.add(Membership(org_id=org.id, user_id=user.id, role=ROLE_OWNER))
    session.add(QueueConfiguration(org_id=org.id))
    for weekday in range(7):
        session.add(
            OperatingHours(
                org_id=org.id,
                weekday=weekday,
                open_time="08:00",
                close_time="17:00",
                is_closed=weekday >= 5,
            )
        )
    await session.commit()

    _set_session(response, user.id)
    return await _identity(session, user)


@router.post("/login")
async def login(
    payload: LoginRequest, response: Response, session: AsyncSession = Depends(get_session)
):
    email = payload.email.lower().strip()
    result = await session.execute(select(User).where(User.email == email))
    user = result.scalar_one_or_none()
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid email or password")
    if not user.is_active:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This account has been deactivated")
    user.last_login_at = utcnow()
    await session.commit()
    _set_session(response, user.id)
    return await _identity(session, user)


@router.post("/refresh")
async def refresh_session(
    request: Request, response: Response, session: AsyncSession = Depends(get_session)
):
    token = request.cookies.get(REFRESH_COOKIE)
    user_id = decode_token(token, "refresh") if token else None
    if user_id is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Session expired")
    user = await session.get(User, user_id)
    if user is None or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Account is inactive")
    access = create_token(user.id, "access", access_expiry() - utcnow())
    response.set_cookie(
        ACCESS_COOKIE,
        access,
        max_age=settings.access_token_minutes * 60,
        path="/",
        httponly=True,
        samesite="lax",
        secure=settings.cookie_secure,
    )
    return {"ok": True}


@router.post("/logout")
async def logout(response: Response):
    _clear_session(response)
    return {"ok": True}


@router.get("/me", response_model=MeResponse)
async def me(user: User = Depends(current_user), session: AsyncSession = Depends(get_session)):
    return await _identity(session, user)


@router.patch("/me", response_model=SimpleMessage)
async def update_profile(
    payload: dict,
    user: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    full_name = str(payload.get("full_name", "")).strip()
    if not (2 <= len(full_name) <= 120):
        raise HTTPException(400, "Full name must be 2-120 characters")
    user.full_name = full_name
    await session.commit()
    return {"message": "Profile updated"}


@router.post("/change-password", response_model=SimpleMessage)
async def change_password(
    payload: ChangePasswordRequest,
    user: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(400, "Current password is incorrect")
    user.password_hash = hash_password(payload.new_password)
    await session.commit()
    return {"message": "Password updated"}
