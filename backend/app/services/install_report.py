"""Read-only reports for operators: who the administrators are, and what
demonstration data an installation holds.

Both only read. Nothing here deletes or changes a row: telling demo records
from an organisation's own by name or email pattern is a guess, and a guess
is not a safe basis for a delete (see the "Moving from a demonstration to
real use" section of docs/admin/bare-metal.md).
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone

from sqlalchemy import func, select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User

# Address domains the demo seeders give their accounts.
DEMO_EMAIL_DOMAINS = ("@turboea.demo", "@nexatech.demo")


@dataclass(frozen=True)
class AdminRow:
    email: str
    is_active: bool
    auth_provider: str
    has_password: bool
    locked: bool
    last_login: datetime | None


async def list_admins(db: AsyncSession) -> list[AdminRow]:
    now = datetime.now(timezone.utc)
    users = (
        await db.scalars(select(User).where(User.role == "admin").order_by(func.lower(User.email)))
    ).all()
    return [
        AdminRow(
            email=u.email,
            is_active=bool(u.is_active),
            auth_provider=u.auth_provider or "local",
            has_password=bool(u.password_hash),
            locked=bool(u.locked_until and u.locked_until > now),
            last_login=u.last_login,
        )
        for u in users
    ]


@dataclass(frozen=True)
class DemoReport:
    framework_profile: str | None
    profile_version: int | None
    seeders_run: list[str]
    nora_core_cards: int
    nora_core_total: int
    demo_accounts: int
    total_cards: int
    total_users: int


async def demo_report(db: AsyncSession) -> DemoReport:
    from app.models.app_settings import AppSettings
    from app.models.card import Card
    from app.services.seed_demo_nora import DEMO_CARDS
    from app.services.seed_markers import MARKER_KEY

    row = await db.scalar(select(AppSettings).where(AppSettings.id == "default"))
    general = (row.general_settings if row else None) or {}
    markers = general.get(MARKER_KEY) or {}
    keys = [(spec["name"], spec["type"]) for spec in DEMO_CARDS]
    core = (
        await db.scalar(
            select(func.count()).select_from(Card).where(tuple_(Card.name, Card.type).in_(keys))
        )
        if keys
        else 0
    )
    demo_accounts = await _count_demo_accounts(db)
    return DemoReport(
        framework_profile=general.get("frameworkProfile"),
        profile_version=general.get("noraProfileVersion"),
        seeders_run=sorted(k for k, v in markers.items() if v),
        nora_core_cards=int(core or 0),
        nora_core_total=len(keys),
        demo_accounts=demo_accounts,
        total_cards=int(await db.scalar(select(func.count()).select_from(Card)) or 0),
        total_users=int(await db.scalar(select(func.count()).select_from(User)) or 0),
    )


async def _count_demo_accounts(db: AsyncSession) -> int:
    from sqlalchemy import or_

    email = func.lower(User.email)
    count = await db.scalar(
        select(func.count())
        .select_from(User)
        .where(or_(*(email.endswith(domain) for domain in DEMO_EMAIL_DOMAINS)))
    )
    return int(count or 0)
