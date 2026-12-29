"""Server-side revocation of session tokens.

Two mechanisms, because they answer different questions:

- **Every session of a user** — ``users.session_generation``. Bumped whenever
  the account's password is set or replaced; every token carries the
  generation it was issued under (``gen`` claim) and is refused once the
  counter has moved on. A counter, not a timestamp: JWT ``iat`` is whole
  seconds, so a time cutoff cannot refuse a token issued earlier in the same
  second as the reset without also refusing the one issued just after it.
- **One session** — a ``revoked_sessions`` row keyed by the token's ``sid``
  claim, written at logout. ``sid`` and ``gen`` are carried through
  ``/auth/refresh`` and impersonation, so a copy of the token that was
  refreshed elsewhere is the same session and dies with it.

A token without ``sid`` or ``gen`` was issued before this scheme existed and
can be revoked by neither mechanism, so it is refused outright: such a user
signs in once more after the upgrade.

Every place that turns a token into a user must ask ``token_is_revoked``:
``get_current_user`` (``api/deps.py``) and the SSE stream (``api/v1/events.py``,
at open and again periodically while it runs). None of these helpers commit —
the caller owns the transaction.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, func, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm.attributes import set_committed_value

from app.config import settings
from app.models.revoked_session import RevokedSession
from app.models.user import User
from app.services.stream_revalidation import USER_OPTION, note_revoked_sid


def token_generation(payload: dict) -> int | None:
    """The ``gen`` claim, or None when the token has none (or a non-integer)."""
    gen = payload.get("gen")
    # ``bool`` is an ``int``; a token claiming ``gen: true`` is not a generation.
    if isinstance(gen, bool) or not isinstance(gen, int):
        return None
    return gen


def is_stale_generation(user: User, payload: dict) -> bool:
    """True when the token was issued before the user's sessions were last ended."""
    gen = token_generation(payload)
    return gen is None or gen != (user.session_generation or 0)


async def token_is_revoked(db: AsyncSession, user: User, payload: dict) -> bool:
    """Whether this token's session was revoked, for the user or on its own."""
    if is_stale_generation(user, payload):
        return True
    sid = payload.get("sid")
    if not isinstance(sid, str) or not sid:
        # Pre-upgrade token: logout could never revoke it, so refuse it now.
        return True
    hit = await db.execute(select(RevokedSession.sid).where(RevokedSession.sid == sid))
    return hit.first() is not None


async def revoke_all_sessions(db: AsyncSession, user: User, now: datetime) -> None:
    """Refuse every token issued to ``user`` until ``now``.

    Called by ``session_validity.end_sessions`` only, which also ends the AI
    tools' connections: a caller that wants sessions ended calls that one.

    The increment runs in the database, not on the loaded object: two password
    changes that both read generation N must end at N+2, or a token issued
    between their commits would survive the second one. The ``UPDATE`` holds
    the row lock until the caller commits, so a concurrent change waits and
    increments the committed value. Tokens minted afterwards must pass
    ``generation=user.session_generation``, which is set to the value written.
    """
    result = await db.execute(
        update(User)
        .where(User.id == user.id)
        .values(
            session_generation=func.coalesce(User.session_generation, 0) + 1,
            sessions_valid_after=now,
        )
        .returning(User.session_generation)
        .execution_options(synchronize_session=False, **{USER_OPTION: str(user.id)})
    )
    # Committed values: the ORM must not write a stale copy back over them.
    set_committed_value(user, "session_generation", result.scalar_one())
    set_committed_value(user, "sessions_valid_after", now)


async def revoke_session(db: AsyncSession, payload: dict | None) -> None:
    """Revoke the one session ``payload`` belongs to (logout)."""
    now = datetime.now(timezone.utc)
    # Rows past their date revoke nothing any more; clear them while here.
    await db.execute(delete(RevokedSession).where(RevokedSession.expires_at < now))
    sid = (payload or {}).get("sid")
    if not isinstance(sid, str) or not sid:
        return
    # The ledger is a core INSERT the ORM hooks cannot see: name the session so
    # its open event streams re-check as soon as this commits.
    note_revoked_sid(db.sync_session, sid[:64])
    await db.execute(
        pg_insert(RevokedSession)
        .values(
            sid=sid[:64],
            expires_at=now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
        )
        .on_conflict_do_nothing(index_elements=[RevokedSession.sid])
    )
