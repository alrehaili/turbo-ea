"""Who may take which step of an assessment, and what is kept (GovOrg, GD-32).

Four parts, each with its own authority:

* the **preparer** collects the evidence (``assessments.manage``, or the owner);
* the **reviewer** checks somebody else's work (``assessments.review``);
* the **owner** of the capability, or the delegate the owner named, confirms it;
* the **approver** decides a target, a closure or a shared assessment
  (``governance.approve_step``) and had no other part in it.

Review and approval need the permission granted by name: the administrator
wildcard and "view as role" do not give it.

Helpers flush at most and never commit.

[FORK]
"""

from __future__ import annotations

import uuid
from collections.abc import Iterable
from datetime import date, datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.arb_review import ArbReview
from app.models.architecture_assessment import (
    ArchitectureAssessment,
    ArchitectureAssessmentItem,
    ArchitectureGap,
    ArchitectureGapProject,
    AssessmentDelegation,
    CapabilityAssessment,
)
from app.models.stakeholder import Stakeholder
from app.models.tech_standard import StandardException
from app.models.user import User
from app.services import semantics
from app.services.arb_status import DECIDED_STATUSES
from app.services.event_bus import event_bus
from app.services.governance_transitions import LifecycleError

OWNER_ROLE = "responsible"


def now() -> datetime:
    return datetime.now(timezone.utc)


def filled(value: str | None) -> str | None:
    return (value or "").strip() or None


def sign(row: Any, step: str, user: User, *, for_name: str | None = None) -> None:
    """Add a step to the record's own list of who did what."""
    entry = {
        "step": step,
        "user_id": str(user.id),
        "name": user.display_name,
        "at": now().isoformat(),
    }
    if for_name:
        entry["for_name"] = for_name
    row.signatures = [*(row.signatures or []), entry]


def signers(row: Any) -> set[uuid.UUID]:
    """Everybody who took a step on this record, a returned or edited one included."""
    return {uuid.UUID(s["user_id"]) for s in row.signatures or [] if s.get("user_id")}


def require_independent(user: User, others: Iterable[uuid.UUID | None], message: str) -> None:
    if user.id in set(others):
        raise LifecycleError(403, "not_independent", message)


async def is_owner(db: AsyncSession, card_id: uuid.UUID, user_id: uuid.UUID) -> bool:
    """Whether the user holds the owner role on this capability. An
    administrator who does not hold it is not the owner."""
    row = await db.execute(
        select(Stakeholder.id)
        .where(
            Stakeholder.card_id == card_id,
            Stakeholder.user_id == user_id,
            Stakeholder.role == OWNER_ROLE,
        )
        .limit(1)
    )
    return row.scalar_one_or_none() is not None


# ── Delegation ───────────────────────────────────────────────────────────


async def delegations_of(db: AsyncSession, card_id: uuid.UUID) -> list[AssessmentDelegation]:
    rows = await db.execute(
        select(AssessmentDelegation)
        .where(AssessmentDelegation.card_id == card_id)
        .order_by(AssessmentDelegation.created_at.desc())
    )
    return list(rows.scalars().all())


async def active_delegation(
    db: AsyncSession, card_id: uuid.UUID, user_id: uuid.UUID
) -> AssessmentDelegation | None:
    """A delegation the user can act on today, given by a present owner."""
    rows = await db.execute(
        select(AssessmentDelegation)
        .join(
            Stakeholder,
            (Stakeholder.card_id == AssessmentDelegation.card_id)
            & (Stakeholder.user_id == AssessmentDelegation.owner_id)
            & (Stakeholder.role == OWNER_ROLE),
        )
        .where(
            AssessmentDelegation.card_id == card_id,
            AssessmentDelegation.delegate_id == user_id,
            AssessmentDelegation.revoked_at.is_(None),
            AssessmentDelegation.valid_until >= now().date(),
        )
        .order_by(AssessmentDelegation.valid_until.desc())
        .limit(1)
    )
    return rows.scalars().first()


async def delegate(
    db: AsyncSession,
    card_id: uuid.UUID,
    owner: User,
    delegate_to: User | None,
    valid_until: date,
    reason: str | None,
) -> AssessmentDelegation:
    if not await is_owner(db, card_id, owner.id):
        raise LifecycleError(403, "owner_only", "Only the owner of the capability can delegate")
    if delegate_to is None or not delegate_to.is_active:
        raise LifecycleError(422, "user_required", "Choose an active user")
    if delegate_to.id == owner.id:
        raise LifecycleError(422, "same_person", "You are the owner already")
    if valid_until < now().date():
        raise LifecycleError(422, "past_date", "The delegation must end today or later")
    if filled(reason) is None:
        raise LifecycleError(422, "reason_required", "Say why this is delegated")
    row = AssessmentDelegation(
        card_id=card_id,
        owner_id=owner.id,
        delegate_id=delegate_to.id,
        valid_until=valid_until,
        reason=filled(reason),
    )
    db.add(row)
    await db.flush()
    await event_bus.publish(
        "assessment_delegation.granted",
        {"name": delegate_to.display_name, "valid_until": valid_until.isoformat()},
        db=db,
        card_id=card_id,
        user_id=owner.id,
    )
    return row


async def revoke(db: AsyncSession, row: AssessmentDelegation, user: User) -> None:
    if not await is_owner(db, row.card_id, user.id):
        raise LifecycleError(
            403, "owner_only", "Only the owner of the capability can end a delegation"
        )
    if row.revoked_at is not None:
        raise LifecycleError(409, "revoked", "This delegation has already ended")
    row.revoked_at = now()
    await db.flush()
    await event_bus.publish(
        "assessment_delegation.revoked", {}, db=db, card_id=row.card_id, user_id=user.id
    )


# ── Retention ────────────────────────────────────────────────────────────


async def held_card_ids(db: AsyncSession, card_ids: Iterable[uuid.UUID]) -> set[uuid.UUID]:
    """The cards an approved record is about, or that a standards exception is
    limited to. They can be archived but not deleted for good: the deletion
    would take the approval record with it."""
    ids = list(card_ids)
    if not ids or not semantics.is_govorg():
        return set()
    decided = ArchitectureAssessment.decided_at.is_not(None)
    queries = (
        select(CapabilityAssessment.card_id).where(
            CapabilityAssessment.card_id.in_(ids),
            CapabilityAssessment.confirmed_at.is_not(None)
            | CapabilityAssessment.target_approved_at.is_not(None),
        ),
        select(ArchitectureGap.card_id).where(ArchitectureGap.card_id.in_(ids)),
        select(ArchitectureGapProject.project_id).where(ArchitectureGapProject.project_id.in_(ids)),
        select(ArchitectureAssessment.subject_card_id).where(
            ArchitectureAssessment.subject_card_id.in_(ids), decided
        ),
        select(ArchitectureAssessment.related_card_id).where(
            ArchitectureAssessment.related_card_id.in_(ids), decided
        ),
        select(ArchitectureAssessmentItem.card_id)
        .join(
            ArchitectureAssessment,
            ArchitectureAssessment.id == ArchitectureAssessmentItem.assessment_id,
        )
        .where(ArchitectureAssessmentItem.card_id.in_(ids), decided),
        select(StandardException.product_id).where(StandardException.product_id.in_(ids)),
        select(ArbReview.subject_card_id).where(
            ArbReview.subject_card_id.in_(ids), ArbReview.status.in_(DECIDED_STATUSES)
        ),
    )
    held: set[uuid.UUID] = set()
    for query in queries:
        held.update(i for i in (await db.execute(query)).scalars().all() if i is not None)
    return held
