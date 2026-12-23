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

from sqlalchemy import func, select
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
    seeders_run: list[str]
    demo_accounts: int
    total_cards: int
    total_users: int


async def demo_report(db: AsyncSession) -> DemoReport:
    from app.models.app_settings import AppSettings
    from app.models.card import Card
    from app.services.seed_markers import MARKER_KEY

    row = await db.scalar(select(AppSettings).where(AppSettings.id == "default"))
    general = (row.general_settings if row else None) or {}
    markers = general.get(MARKER_KEY) or {}
    demo_accounts = await _count_demo_accounts(db)
    return DemoReport(
        framework_profile=general.get("frameworkProfile"),
        seeders_run=sorted(k for k, v in markers.items() if v),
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
