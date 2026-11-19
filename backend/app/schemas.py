from __future__ import annotations

import re
import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from .utils import UTC

SLUG_RE = re.compile(r"^[a-z0-9](?:[a-z0-9-]{1,58}[a-z0-9])?$")
PREFIX_RE = re.compile(r"^[A-Z0-9]{1,2}$")


def _utc(value: datetime | None) -> str | None:
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=UTC)
    return value.astimezone(UTC).isoformat().replace("+00:00", "Z")


UtcDateTime = Annotated[datetime, Field()]


class ApiModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class RegisterRequest(BaseModel):
    org_name: str = Field(min_length=2, max_length=140)
    slug: str | None = Field(default=None, max_length=60)
    admin_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    timezone: str = Field(default="UTC", max_length=64)

    @field_validator("slug")
    @classmethod
    def valid_slug(cls, value: str | None):
        if value is not None and not SLUG_RE.match(value):
            raise ValueError("Slug must be lowercase letters, numbers and dashes")
        return value


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1)
    new_password: str = Field(min_length=8, max_length=128)


class OrganizationUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=140)
    description: str | None = Field(default=None, max_length=2000)
    logo_url: str | None = Field(default=None, max_length=500)
    contact_email: str | None = Field(default=None, max_length=160)
    contact_phone: str | None = Field(default=None, max_length=40)
    address: str | None = Field(default=None, max_length=300)
    timezone: str | None = Field(default=None, max_length=64)


class SettingsUpdate(BaseModel):
    almost_turn_threshold: int = Field(ge=0, le=20)
    alert_threshold: int = Field(ge=1, le=500)
    eta_history_days: int = Field(ge=1, le=365)
    priority_enabled: bool
    allow_public_cancel: bool


class OperatingHourIn(BaseModel):
    weekday: int = Field(ge=0, le=6)
    open_time: str = Field(pattern=r"^\d{2}:\d{2}$")
    close_time: str = Field(pattern=r"^\d{2}:\d{2}$")
    is_closed: bool = False


class OperatingHoursUpdate(BaseModel):
    days: list[OperatingHourIn] = Field(min_length=7, max_length=7)


class ServiceCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=400)
    prefix: str = Field(min_length=1, max_length=2)
    avg_duration_minutes: int = Field(default=10, ge=1, le=240)
    allow_priority: bool = False
    is_active: bool = True
    sort_order: int = Field(default=0, ge=0, le=999)

    @field_validator("prefix")
    @classmethod
    def normalize_prefix(cls, value: str):
        value = value.strip().upper()
        if not PREFIX_RE.match(value):
            raise ValueError("Prefix must be 1-2 letters or digits")
        return value


class ServiceUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=400)
    prefix: str | None = Field(default=None, min_length=1, max_length=2)
    avg_duration_minutes: int | None = Field(default=None, ge=1, le=240)
    allow_priority: bool | None = None
    is_active: bool | None = None
    sort_order: int | None = Field(default=None, ge=0, le=999)

    @field_validator("prefix")
    @classmethod
    def normalize_prefix(cls, value: str | None):
        if value is None:
            return value
        value = value.strip().upper()
        if not PREFIX_RE.match(value):
            raise ValueError("Prefix must be 1-2 letters or digits")
        return value


class CounterCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    service_ids: list[uuid.UUID] = Field(default_factory=list)
    is_open: bool = True


class CounterUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    service_ids: list[uuid.UUID] | None = None
    is_open: bool | None = None


class EmployeeCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    role: Literal["staff", "admin"] = "staff"
    counter_ids: list[uuid.UUID] = Field(default_factory=list)


class EmployeeUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    role: Literal["staff", "admin"] | None = None
    is_active: bool | None = None
    password: str | None = Field(default=None, min_length=8, max_length=128)
    counter_ids: list[uuid.UUID] | None = None


class JoinTicketRequest(BaseModel):
    service_id: uuid.UUID
    priority: Literal["normal", "priority", "emergency"] = "normal"
    customer_name: str | None = Field(default=None, max_length=120)
    customer_phone: str | None = Field(default=None, max_length=40)


class TransferRequest(BaseModel):
    service_id: uuid.UUID


class CallNextRequest(BaseModel):
    counter_id: uuid.UUID
    service_id: uuid.UUID | None = None


class TicketActionRequest(BaseModel):
    reason: str | None = Field(default=None, max_length=120)


# ---- response models -------------------------------------------------------


class MembershipOut(ApiModel):
    org_id: uuid.UUID
    role: str
    is_active: bool


class UserOut(ApiModel):
    id: uuid.UUID
    email: str
    full_name: str
    is_active: bool
    memberships: list[MembershipOut] = []


class MeResponse(BaseModel):
    user: UserOut
    organizations: list[dict]


class OrgOut(ApiModel):
    id: uuid.UUID
    slug: str
    name: str
    description: str | None
    logo_url: str | None
    contact_email: str | None
    contact_phone: str | None
    address: str | None
    timezone: str
    is_active: bool


class ServiceOut(ApiModel):
    id: uuid.UUID
    name: str
    description: str | None
    prefix: str
    avg_duration_minutes: int
    allow_priority: bool
    is_active: bool
    sort_order: int


class CounterOut(ApiModel):
    id: uuid.UUID
    name: str
    is_open: bool
    services: list[ServiceOut] = []


class EmployeeOut(BaseModel):
    id: uuid.UUID
    full_name: str
    email: str
    role: str
    is_active: bool
    counter_ids: list[uuid.UUID] = []
    created_at: str | None = None


class AuthResponse(BaseModel):
    user: UserOut
    organizations: list[dict]


class SimpleMessage(BaseModel):
    message: str
