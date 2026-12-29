"""Administrator access granted from the server, never through the API.

Two paths create or repair a local administrator account, and both need
access to the server rather than to the app:

- ``ensure_bootstrap_admin`` runs at start-up from
  ``TURBO_EA_BOOTSTRAP_ADMIN_EMAIL`` / ``TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD``.
  Self-registration is off in this build, so this is how the first
  administrator of a new installation appears. It acts only while the
  database holds no administrator, and it never changes an existing account:
  on a database carried over from an earlier installation the variables are
  ignored, and its ``ADMIN_EXISTS`` outcome is what lets start-up say so
  instead of leaving the operator to guess why the configured credentials do
  not work.
- ``reset_admin_password`` is the recovery command behind
  ``python -m app.cli reset-admin-password``: it sets a new password on an
  account, makes it a usable local administrator again (active, unlocked, any
  pending set-password link retired) and records the reset in the security
  log. It replaces the hand-written SQL that recovery used to need.

Neither function commits: the caller owns the session.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum

from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models.user import User
from app.schemas.auth import RegisterRequest
from app.services import audit_log, session_validity

ADMIN_ROLE = "admin"
DEFAULT_DISPLAY_NAME = "Administrator"
RECOVERY_REASON = "Reset on the server with the administrator recovery command"


class BootstrapOutcome(str, Enum):
    NOT_CONFIGURED = "not_configured"
    ADMIN_EXISTS = "admin_exists"
    CREATED = "created"


@dataclass(frozen=True)
class RecoveryResult:
    email: str
    created: bool
    promoted: bool
    unlocked: bool


def _credentials(email: str, password: str) -> RegisterRequest:
    """Validate an email and password with the rules registration uses.

    Raises ``ValueError`` naming each broken rule when either is unacceptable,
    so no server-side path can set a weaker password than the app accepts.
    """
    try:
        return RegisterRequest(
            email=email.strip().lower(),
            display_name=DEFAULT_DISPLAY_NAME,
            password=password,
        )
    except ValidationError as exc:
        reasons = [str(e["msg"]).removeprefix("Value error, ") for e in exc.errors()]
        raise ValueError("; ".join(reasons)) from None


async def _find_by_email(db: AsyncSession, email: str) -> User | None:
    return await db.scalar(select(User).where(func.lower(User.email) == email.strip().lower()))


async def ensure_bootstrap_admin(db: AsyncSession, email: str, password: str) -> BootstrapOutcome:
    """Create the configured first administrator when the database has none."""
    if not email and not password:
        return BootstrapOutcome.NOT_CONFIGURED
    admin_id = await db.scalar(select(User.id).where(User.role == ADMIN_ROLE).limit(1))
    if admin_id is not None:
        return BootstrapOutcome.ADMIN_EXISTS
    try:
        credentials = _credentials(email, password)
    except ValueError:
        raise RuntimeError(
            "Set a valid TURBO_EA_BOOTSTRAP_ADMIN_EMAIL and "
            "TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD (at least 10 characters, "
            "including an uppercase letter and a digit)."
        ) from None
    if await _find_by_email(db, credentials.email) is not None:
        raise RuntimeError("Bootstrap email already belongs to an existing account.")
    db.add(
        User(
            email=credentials.email,
            display_name=credentials.display_name,
            password_hash=hash_password(credentials.password),
            role=ADMIN_ROLE,
            auth_provider="local",
            is_active=True,
        )
    )
    await db.flush()
    return BootstrapOutcome.CREATED


async def reset_admin_password(
    db: AsyncSession, *, email: str, password: str, create: bool = False
) -> RecoveryResult:
    """Give ``email`` a new password and make it a working local administrator.

    Raises ``ValueError`` when the password (or, for a new account, the email)
    breaks the app's rules, and ``LookupError`` when no account has that email
    and ``create`` is false.
    """
    credentials = _credentials(email, password)
    user = await _find_by_email(db, credentials.email)
    created = user is None
    if user is None:
        if not create:
            raise LookupError(f"No account uses the email {credentials.email}.")
        user = User(email=credentials.email, display_name=credentials.display_name)
        db.add(user)
    promoted = not created and user.role != ADMIN_ROLE
    unlocked = not created and (bool(user.failed_login_attempts) or user.locked_until is not None)

    user.password_hash = hash_password(credentials.password)
    user.role = ADMIN_ROLE
    user.auth_provider = "local"
    user.is_active = True
    user.password_setup_token = None
    user.failed_login_attempts = 0
    user.locked_until = None
    await db.flush()
    if not created:
        # As every other password change does: whoever held the account is out.
        await session_validity.end_sessions(db, user)

    await audit_log.record(
        db,
        action="auth.password.reset",
        category="auth",
        subject_email=user.email,
        reason=RECOVERY_REASON,
    )
    return RecoveryResult(email=user.email, created=created, promoted=promoted, unlocked=unlocked)
