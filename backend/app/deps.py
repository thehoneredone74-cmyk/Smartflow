from __future__ import annotations

import uuid
from dataclasses import dataclass

from fastapi import Cookie, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .db import get_session
from .models import (
    ROLE_ADMIN,
    ROLE_OWNER,
    ROLE_STAFF,
    Membership,
    Organization,
    User,
)
from .security import ACCESS_COOKIE, REFRESH_COOKIE, decode_token


async def current_user(
    sf_access: str | None = Cookie(default=None, alias=ACCESS_COOKIE),
    session: AsyncSession = Depends(get_session),
) -> User:
    if not sf_access:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated")
    user_id = decode_token(sf_access, "access")
    if user_id is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Session expired")
    user = await session.get(User, user_id)
    if user is None or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Account is inactive")
    return user


async def optional_user(
    request: Request,
    session: AsyncSession = Depends(get_session),
) -> User | None:
    token = request.cookies.get(ACCESS_COOKIE) or request.cookies.get(REFRESH_COOKIE)
    if not token:
        return None
    for token_type in ("access", "refresh"):
        value = request.cookies.get(ACCESS_COOKIE if token_type == "access" else REFRESH_COOKIE)
        user_id = decode_token(value, token_type) if value else None
        if user_id:
            user = await session.get(User, user_id)
            if user and user.is_active:
                return user
    return None


@dataclass
class OrgContext:
    org: Organization
    membership: Membership
    user: User
    session: AsyncSession

    @property
    def role(self) -> str:
        return self.membership.role

    @property
    def is_admin(self) -> bool:
        return self.membership.role in (ROLE_OWNER, ROLE_ADMIN)


async def get_org_context(
    slug: str,
    user: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
) -> OrgContext:
    result = await session.execute(select(Organization).where(Organization.slug == slug.lower()))
    org = result.scalar_one_or_none()
    if org is None or not org.is_active:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Organization not found")
    result = await session.execute(
        select(Membership).where(Membership.org_id == org.id, Membership.user_id == user.id)
    )
    membership = result.scalar_one_or_none()
    if membership is None or not membership.is_active:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You do not have access to this organization")
    return OrgContext(org=org, membership=membership, user=user, session=session)


async def admin_context(ctx: OrgContext = Depends(get_org_context)) -> OrgContext:
    if not ctx.is_admin:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Administrator access required")
    return ctx


async def staff_context(ctx: OrgContext = Depends(get_org_context)) -> OrgContext:
    if ctx.role not in (ROLE_OWNER, ROLE_ADMIN, ROLE_STAFF):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Staff access required")
    return ctx


async def require_org_by_slug(slug: str, session: AsyncSession) -> Organization:
    result = await session.execute(select(Organization).where(Organization.slug == slug.lower()))
    org = result.scalar_one_or_none()
    if org is None or not org.is_active:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Organization not found")
    return org


def parse_uuid(value: str, label: str = "resource") -> uuid.UUID:
    try:
        return uuid.UUID(value)
    except ValueError:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"{label.title()} not found")
