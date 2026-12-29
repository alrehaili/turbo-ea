"""Administrator access from the server: the start-up bootstrap and the
``reset-admin-password`` recovery command (``app/services/admin_access.py``)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import func, select

from app.core.security import verify_password
from app.models.audit_log import AuditLogEntry
from app.models.user import User
from app.services.admin_access import (
    RECOVERY_REASON,
    BootstrapOutcome,
    ensure_bootstrap_admin,
    reset_admin_password,
)
from tests.conftest import create_user

GOOD = "NewPassword42"


async def _user(db, email: str) -> User | None:
    return await db.scalar(select(User).where(func.lower(User.email) == email.lower()))


async def _admin_count(db) -> int:
    return await db.scalar(select(func.count()).select_from(User).where(User.role == "admin"))


class TestEnsureBootstrapAdmin:
    async def test_nothing_configured_does_nothing(self, db):
        assert await ensure_bootstrap_admin(db, "", "") is BootstrapOutcome.NOT_CONFIGURED
        assert await _admin_count(db) == 0

    async def test_creates_the_first_administrator(self, db):
        outcome = await ensure_bootstrap_admin(db, "  First.Admin@Example.org ", GOOD)
        assert outcome is BootstrapOutcome.CREATED
        user = await _user(db, "first.admin@example.org")
        assert user.email == "first.admin@example.org"
        assert user.role == "admin"
        assert user.auth_provider == "local"
        assert user.is_active is True
        assert user.display_name == "Administrator"
        assert verify_password(GOOD, user.password_hash)

    async def test_an_existing_administrator_wins_and_is_untouched(self, db):
        existing = await create_user(db, email="old-admin@example.org", role="admin")
        old_hash = existing.password_hash
        outcome = await ensure_bootstrap_admin(db, "new-admin@example.org", GOOD)
        assert outcome is BootstrapOutcome.ADMIN_EXISTS
        assert await _user(db, "new-admin@example.org") is None
        assert existing.password_hash == old_hash

    async def test_a_member_does_not_count_as_an_administrator(self, db):
        await create_user(db, email="member@example.org", role="member")
        assert await ensure_bootstrap_admin(db, "boss@example.org", GOOD) is (
            BootstrapOutcome.CREATED
        )

    @pytest.mark.parametrize(
        ("email", "password"),
        [
            ("admin@example.org", "short1A"),
            ("admin@example.org", "nouppercase12"),
            ("admin@example.org", "NoDigitsHere"),
            ("not-an-email", GOOD),
            ("", GOOD),
        ],
    )
    async def test_invalid_settings_stop_the_start(self, db, email, password):
        with pytest.raises(RuntimeError, match="at least 10 characters"):
            await ensure_bootstrap_admin(db, email, password)
        assert await _admin_count(db) == 0

    async def test_an_email_already_used_by_a_member_stops_the_start(self, db):
        await create_user(db, email="taken@example.org", role="member")
        with pytest.raises(RuntimeError, match="already belongs to an existing account"):
            await ensure_bootstrap_admin(db, "Taken@Example.org", GOOD)


class TestResetAdminPassword:
    async def test_repairs_every_field_that_blocks_a_sign_in(self, db):
        user = await create_user(db, email="locked@example.org", role="member")
        user.auth_provider = "sso"
        user.is_active = False
        user.password_setup_token = "pending-token"
        user.failed_login_attempts = 5
        user.locked_until = datetime.now(timezone.utc) + timedelta(minutes=15)
        await db.flush()

        result = await reset_admin_password(db, email="locked@example.org", password=GOOD)

        assert (result.email, result.created, result.promoted, result.unlocked) == (
            "locked@example.org",
            False,
            True,
            True,
        )
        assert verify_password(GOOD, user.password_hash)
        assert user.role == "admin"
        assert user.auth_provider == "local"
        assert user.is_active is True
        assert user.password_setup_token is None
        assert user.failed_login_attempts == 0
        assert user.locked_until is None

    async def test_ends_the_sessions_open_before_it(self, db):
        user = await create_user(db, email="admin@example.org", role="admin")
        await db.flush()
        generation = user.session_generation or 0
        await reset_admin_password(db, email="admin@example.org", password=GOOD)
        assert user.session_generation == generation + 1
        assert user.sessions_valid_after is not None

    async def test_an_unlocked_administrator_is_neither_promoted_nor_unlocked(self, db):
        await create_user(db, email="admin@example.org", role="admin")
        result = await reset_admin_password(db, email="admin@example.org", password=GOOD)
        assert (result.created, result.promoted, result.unlocked) == (False, False, False)

    async def test_a_lock_alone_counts_as_unlocked(self, db):
        user = await create_user(db, email="admin@example.org", role="admin")
        user.locked_until = datetime.now(timezone.utc) + timedelta(minutes=5)
        await db.flush()
        result = await reset_admin_password(db, email="admin@example.org", password=GOOD)
        assert result.unlocked is True

    async def test_failed_attempts_alone_count_as_unlocked(self, db):
        user = await create_user(db, email="admin@example.org", role="admin")
        user.failed_login_attempts = 2
        await db.flush()
        result = await reset_admin_password(db, email="admin@example.org", password=GOOD)
        assert result.unlocked is True

    async def test_matches_the_email_case_insensitively(self, db):
        user = await create_user(db, email="Mixed.Case@Example.org", role="admin")
        result = await reset_admin_password(db, email=" mixed.case@example.ORG ", password=GOOD)
        assert result.email == "Mixed.Case@Example.org"
        assert verify_password(GOOD, user.password_hash)

    async def test_an_unknown_email_is_refused_without_create(self, db):
        with pytest.raises(LookupError, match="nobody@example.org"):
            await reset_admin_password(db, email="nobody@example.org", password=GOOD)
        assert await _user(db, "nobody@example.org") is None

    async def test_create_makes_a_new_administrator(self, db):
        result = await reset_admin_password(
            db, email="Fresh@Example.org", password=GOOD, create=True
        )
        assert (result.email, result.created, result.promoted, result.unlocked) == (
            "fresh@example.org",
            True,
            False,
            False,
        )
        user = await _user(db, "fresh@example.org")
        assert user.role == "admin" and user.is_active and user.auth_provider == "local"
        assert user.display_name == "Administrator"
        assert verify_password(GOOD, user.password_hash)

    @pytest.mark.parametrize(
        ("password", "rule"),
        [
            ("Short1", "at least 10 characters"),
            ("alllowercase1", "uppercase"),
            ("NoDigitsAtAll", "digit"),
        ],
    )
    async def test_a_weak_password_is_refused_and_nothing_changes(self, db, password, rule):
        user = await create_user(db, email="admin@example.org", role="member")
        old_hash = user.password_hash
        with pytest.raises(ValueError, match=rule) as caught:
            await reset_admin_password(db, email="admin@example.org", password=password)
        assert "Value error" not in str(caught.value)
        assert user.password_hash == old_hash and user.role == "member"

    async def test_an_invalid_email_is_refused_even_with_create(self, db):
        with pytest.raises(ValueError):
            await reset_admin_password(db, email="not-an-email", password=GOOD, create=True)

    async def test_the_reset_is_in_the_security_log_without_the_password(self, db):
        await create_user(db, email="admin@example.org", role="admin")
        await reset_admin_password(db, email="admin@example.org", password=GOOD)
        rows = (
            await db.scalars(
                select(AuditLogEntry).where(AuditLogEntry.action == "auth.password.reset")
            )
        ).all()
        assert len(rows) == 1
        assert rows[0].subject_email == "admin@example.org"
        assert rows[0].category == "auth"
        assert RECOVERY_REASON in str(rows[0].details)
        assert GOOD not in str(rows[0].details)
