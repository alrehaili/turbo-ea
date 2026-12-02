"""Read-only operator reports: ``list-admins`` and ``demo-data-report``
(``app/services/install_report.py``)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select

from app.models.app_settings import AppSettings
from app.models.user import User
from app.services.install_report import demo_report, list_admins
from app.services.seed_demo_nora import DEMO_CARDS
from tests.conftest import create_card, create_card_type, create_user


class TestListAdmins:
    async def test_lists_only_administrators_sorted_by_email(self, db):
        await create_user(db, email="b-admin@example.org", role="admin")
        await create_user(db, email="A-admin@example.org", role="admin")
        await create_user(db, email="member@example.org", role="member")
        rows = await list_admins(db)
        assert [r.email for r in rows] == ["A-admin@example.org", "b-admin@example.org"]

    async def test_reports_state_without_secrets(self, db):
        user = await create_user(db, email="admin@example.org", role="admin")
        user.is_active = False
        user.locked_until = datetime.now(timezone.utc) + timedelta(minutes=5)
        user.password_hash = None
        await db.flush()
        (row,) = await list_admins(db)
        assert (row.is_active, row.locked, row.has_password) == (False, True, False)
        assert row.auth_provider == "local"
        assert not hasattr(row, "password_hash")

    async def test_an_expired_lock_is_not_locked(self, db):
        user = await create_user(db, email="admin@example.org", role="admin")
        user.locked_until = datetime.now(timezone.utc) - timedelta(minutes=5)
        await db.flush()
        (row,) = await list_admins(db)
        assert row.locked is False
        assert row.has_password is True

    async def test_none(self, db):
        assert await list_admins(db) == []


class TestDemoReport:
    async def test_counts_what_the_seeders_left(self, db):
        spec = DEMO_CARDS[0]
        await create_card_type(db, key=spec["type"], label=spec["type"])
        await create_card(db, card_type=spec["type"], name=spec["name"])
        await create_card(db, card_type=spec["type"], name="An organisation's own card")
        await create_user(db, email="chief.architect@turboea.demo", role="member")
        await create_user(db, email="Someone@NexaTech.demo", role="member")
        await create_user(db, email="real@example.org", role="admin")
        row = await db.scalar(select(AppSettings).where(AppSettings.id == "default"))
        general = {
            "frameworkProfile": "nora",
            "noraProfileVersion": 19,
            "demoSeeded": {"nora_governance": True, "benefits": True, "never": False},
        }
        if row is None:
            db.add(AppSettings(id="default", general_settings=general))
        else:
            row.general_settings = general
        await db.flush()

        report = await demo_report(db)
        assert report.framework_profile == "nora"
        assert report.profile_version == 19
        assert report.seeders_run == ["benefits", "nora_governance"]
        assert report.nora_core_cards == 1
        assert report.nora_core_total == len(DEMO_CARDS)
        assert report.demo_accounts == 2
        assert report.total_cards == 2
        assert report.total_users == await db.scalar(select(func.count()).select_from(User))

    async def test_an_empty_install(self, db):
        report = await demo_report(db)
        assert report.seeders_run == []
        assert report.nora_core_cards == 0
        assert report.demo_accounts == 0
