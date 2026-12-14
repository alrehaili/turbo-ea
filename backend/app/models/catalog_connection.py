"""A connection to a metadata catalog (OpenMetadata), read-only.

Instance-local: the row holds an encrypted credential and points at a host
that only this instance may reach, so it never travels in a workspace bundle
(``workspace_io/secrets.py``). The base URL is an origin an administrator
types; when the operator sets ``CATALOG_ALLOWED_ORIGINS`` it must be on that
list, and the row alone never widens it (``services/catalog/egress.py``).
"""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, DateTime, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDMixin


class CatalogConnection(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "catalog_connections"

    provider: Mapped[str] = mapped_column(String(30), default="openmetadata")
    name: Mapped[str] = mapped_column(String(200))
    base_url: Mapped[str] = mapped_column(String(500))
    # ``{"_enc": "enc:…"}`` — the bot token, encrypted; never returned.
    credentials: Mapped[dict | None] = mapped_column(JSONB, default=dict)
    # ``{"schemas": [{"id", "fqn", "database_id", "database_fqn",
    #   "service_id", "service_fqn"}]}`` — the server-side allowlist.
    scope: Mapped[dict | None] = mapped_column(JSONB, default=dict)
    timeout_seconds: Mapped[int] = mapped_column(Integer, default=15)
    max_tables: Mapped[int] = mapped_column(Integer, default=50)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    last_check_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_check_status: Mapped[str | None] = mapped_column(String(20), nullable=True)
    # A short, redacted error code and message; never a response body.
    last_check_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    api_version: Mapped[str | None] = mapped_column(String(50), nullable=True)
