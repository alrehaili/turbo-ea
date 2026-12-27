"""Two settings of project governance, kept apart and both audited (WP-1, WP-3).

* **Activation** (technical): from when the platform applies the connected workflow.
  It belongs to this installation and is not copied to another one.
* **Governance effective date** (formal): from when EA governance applies in the
  organization, with its basis. It says which projects predate governance.

Neither sets or implies the other. Every change keeps its date, person and reason.

[FORK]
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.app_settings import AppSettings
from app.models.role import Role
from app.models.user import User
from app.services import semantics
from app.services.governance_transitions import LifecycleError

WORKFLOW = "govorgProjectWorkflow"
EFFECTIVE_DATE = "eaGovernanceEffectiveDate"
DECIDE = "arb.decide"


def _text(value: str | None) -> str | None:
    return (value or "").strip() or None


@dataclass(frozen=True)
class Workflow:
    active: bool = False
    #: Every switch, oldest first: ``{active, at, by, reason}``.
    history: list[dict[str, Any]] = field(default_factory=list)

    def active_on(self, day: date) -> bool:
        """Whether the rules applied on ``day``; the day it was switched off is out."""
        since: date | None = None
        for step in self.history:
            at = date.fromisoformat(step["at"][:10])
            if step["active"]:
                since = since or at
            elif since is not None:
                if since <= day < at:
                    return True
                since = None
        return since is not None and since <= day


@dataclass(frozen=True)
class Effective:
    day: date | None = None
    basis: str | None = None
    #: Every change, oldest first: ``{date, basis, at, by, reason}``.
    history: list[dict[str, Any]] = field(default_factory=list)


def _held(general: dict[str, Any] | None, key: str) -> dict[str, Any]:
    stored = (general or {}).get(key)
    return stored if isinstance(stored, dict) else {}


def workflow_of(general: dict[str, Any] | None) -> Workflow:
    if not semantics.is_govorg():
        return Workflow()
    held = _held(general, WORKFLOW)
    return Workflow(bool(held.get("active")), list(held.get("history") or []))


def effective_of(general: dict[str, Any] | None) -> Effective:
    if not semantics.is_govorg():
        return Effective()
    held = _held(general, EFFECTIVE_DATE)
    day = held.get("date")
    return Effective(
        date.fromisoformat(day) if day else None,
        held.get("basis"),
        list(held.get("history") or []),
    )


async def _general(db: AsyncSession) -> dict[str, Any]:
    rows = await db.execute(select(AppSettings.general_settings).where(AppSettings.id == "default"))
    return rows.scalar_one_or_none() or {}


async def workflow(db: AsyncSession) -> Workflow:
    return workflow_of(await _general(db))


async def effective(db: AsyncSession) -> Effective:
    return effective_of(await _general(db))


async def decision_roles(db: AsyncSession) -> list[str]:
    """Roles that hold the authority to decide by name."""
    rows = await db.execute(select(Role).where(Role.is_archived.is_(False)).order_by(Role.key))
    return [r.key for r in rows.scalars().all() if (r.permissions or {}).get(DECIDE) is True]


def _require_govorg() -> None:
    if not semantics.is_govorg():
        raise LifecycleError(
            422, "govorg_only", "The connected project workflow needs the GovOrg metamodel"
        )


def _entry(reason: str | None, user: User, **values: Any) -> dict[str, Any]:
    reason = _text(reason)
    if reason is None:
        raise LifecycleError(422, "reason_required", "Say why this is changed")
    return {
        **values,
        "at": datetime.now(timezone.utc).isoformat(),
        "by": user.display_name,
        "reason": reason,
    }


async def switched(
    db: AsyncSession, general: dict[str, Any], active: bool, reason: str | None, user: User
) -> dict[str, Any]:
    """The activation setting after this switch."""
    _require_govorg()
    now = workflow_of(general)
    if now.active == active:
        raise LifecycleError(409, "no_change", "The workflow is already in this state")
    if active and not await decision_roles(db):
        raise LifecycleError(
            409, "no_decision_maker", "No role holds the permission to decide board reviews yet"
        )
    return {"active": active, "history": [*now.history, _entry(reason, user, active=active)]}


def dated(
    general: dict[str, Any], day: date | None, basis: str | None, reason: str | None, user: User
) -> dict[str, Any]:
    """The effective date setting after this change."""
    _require_govorg()
    now, basis = effective_of(general), _text(basis)
    if day is not None and basis is None:
        raise LifecycleError(
            422, "basis_required", "Name the decision or document that sets this date"
        )
    if day is None:
        basis = None
    if (day, basis) == (now.day, now.basis):
        raise LifecycleError(409, "no_change", "The date is already recorded")
    iso = day.isoformat() if day else None
    return {
        "date": iso,
        "basis": basis,
        "history": [*now.history, _entry(reason, user, date=iso, basis=basis)],
    }
