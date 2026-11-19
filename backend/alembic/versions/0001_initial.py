"""Initial SmartFlow schema.

Creates every table registered on the declarative metadata. This is the
bootstrap revision for both PostgreSQL (production) and SQLite (local dev).

Revision ID: 0001_initial
Revises:
Create Date: 2026-11-14
"""

from __future__ import annotations

from alembic import op

from app import models  # noqa: F401
from app.db import Base

revision = "0001_initial"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    Base.metadata.create_all(bind=op.get_bind())


def downgrade() -> None:
    Base.metadata.drop_all(bind=op.get_bind())
