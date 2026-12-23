"""The shared store of architecture assessment results (GovOrg, WP3.2).

One assessment has a kind, a scope, a date, the rule version applied and its
items; each item is a criterion, the card it is about and one of the five shared
results. What was not looked at is stored as *not assessed*, never left out.

``draft → submitted → approved | conditional | rejected``; a rejected one may be
corrected and submitted again. Whoever wrote any part of it cannot decide it.
Approving a new assessment with the same kind, subject and scope replaces the
earlier one, which is kept.

Helpers flush at most and never commit.

[FORK]
"""

from __future__ import annotations

import uuid
from collections import Counter
from collections.abc import Iterable
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.architecture_assessment import (
    ASSESSMENT_RESULTS,
    ArchitectureAssessment,
    ArchitectureAssessmentItem,
)
from app.models.card import Card
from app.models.governance_transition import INSTRUMENT_ASSESSMENT
from app.models.tech_standard import StandardException
from app.models.user import User
from app.services import semantics
from app.services.capability_gaps import rule_version
from app.services.governance_transitions import LifecycleError, record_transition

EDITABLE = ("draft", "rejected")
DECISIONS = ("approved", "conditional", "rejected")


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _text(value: str | None) -> str | None:
    return (value or "").strip() or None


def result_counts(items: Iterable[ArchitectureAssessmentItem]) -> dict[str, int]:
    """Items per result; every result is listed, so nothing missing is hidden."""
    found = Counter(item.result for item in items)
    return {result: found[result] for result in ASSESSMENT_RESULTS}


async def items_of(
    db: AsyncSession, assessment_ids: Iterable[uuid.UUID]
) -> dict[uuid.UUID, list[ArchitectureAssessmentItem]]:
    ids = list(assessment_ids)
    out: dict[uuid.UUID, list[ArchitectureAssessmentItem]] = {i: [] for i in ids}
    if ids:
        rows = await db.execute(
            select(ArchitectureAssessmentItem)
            .where(ArchitectureAssessmentItem.assessment_id.in_(ids))
            .order_by(
                ArchitectureAssessmentItem.sort_order,
                ArchitectureAssessmentItem.created_at,
                ArchitectureAssessmentItem.id,
            )
        )
        for item in rows.scalars().all():
            out[item.assessment_id].append(item)
    return out


def _require_editable(row: ArchitectureAssessment) -> None:
    if row.status not in EDITABLE:
        raise LifecycleError(
            409, "not_editable", "Only a draft or rejected assessment can be changed"
        )


def _check(row: ArchitectureAssessment) -> None:
    if row.title is None or row.scope is None or row.as_of is None:
        raise LifecycleError(
            422, "scope_required", "An assessment needs a title, a scope and a date"
        )
    if row.as_of > _now().date():
        raise LifecycleError(422, "future_date", "The assessment date cannot be in the future")


async def create(
    db: AsyncSession, values: dict, subject: Card | None, user: User
) -> ArchitectureAssessment:
    if values["kind"] == "project_alignment" and (
        subject is None or subject.type != semantics.type_key("delivery")
    ):
        raise LifecycleError(422, "project_required", "An alignment assessment is about a project")
    row = ArchitectureAssessment(
        kind=values["kind"],
        title=_text(values["title"]),
        scope=_text(values["scope"]),
        as_of=values["as_of"],
        subject_card_id=subject.id if subject else None,
        rule_version=await rule_version(db),
        status="draft",
        created_by=user.id,
    )
    _check(row)
    db.add(row)
    await db.flush()
    record_transition(db, INSTRUMENT_ASSESSMENT, row.id, None, "draft", user.id)
    return row


async def update(db: AsyncSession, row: ArchitectureAssessment, values: dict) -> None:
    _require_editable(row)
    for key in ("title", "scope"):
        if key in values:
            setattr(row, key, _text(values[key]))
    if "as_of" in values:
        row.as_of = values["as_of"]
    _check(row)
    await db.flush()


async def save_item(
    db: AsyncSession,
    row: ArchitectureAssessment,
    item: ArchitectureAssessmentItem | None,
    values: dict,
    user: User,
) -> ArchitectureAssessmentItem:
    """Add a result, or change one."""
    _require_editable(row)
    if item is None:
        item = ArchitectureAssessmentItem(assessment_id=row.id, result="not_assessed", sort_order=0)
        db.add(item)
    for key, value in values.items():
        setattr(item, key, _text(value) if isinstance(value, str) else value)
    if item.criterion is None:
        raise LifecycleError(422, "criterion_required", "Name what was checked")
    if item.result != "approved_exception":
        item.exception_id = None
    item.recorded_by = user.id
    await _check_item(db, row, item)
    await db.flush()
    return item


async def _check_item(
    db: AsyncSession, row: ArchitectureAssessment, item: ArchitectureAssessmentItem
) -> None:
    if item.result in ("compliant", "non_compliant") and item.evidence is None:
        raise LifecycleError(
            422, "evidence_required", f"“{item.criterion}” needs evidence for its result"
        )
    if item.result == "not_applicable" and item.evidence is None:
        raise LifecycleError(422, "reason_required", f"Say why “{item.criterion}” does not apply")
    if item.result != "approved_exception":
        return
    exception = await db.get(StandardException, item.exception_id) if item.exception_id else None
    if (
        exception is None
        or exception.status != "approved"
        or exception.card_id is None
        or exception.card_id != item.card_id
        or (exception.expiry_date is not None and exception.expiry_date < row.as_of)
    ):
        raise LifecycleError(
            422,
            "exception_required",
            f"“{item.criterion}” needs an approved exception for the same card, "
            "valid on the assessment date",
        )


async def delete_item(
    db: AsyncSession, row: ArchitectureAssessment, item: ArchitectureAssessmentItem
) -> None:
    _require_editable(row)
    await db.delete(item)
    await db.flush()


async def submit(db: AsyncSession, row: ArchitectureAssessment, user: User) -> None:
    _require_editable(row)
    items = (await items_of(db, [row.id]))[row.id]
    if not items:
        raise LifecycleError(422, "no_items", "Add at least one result before submitting")
    for item in items:
        await _check_item(db, row, item)
    before, row.status = row.status, "submitted"
    row.rule_version = await rule_version(db)
    row.submitted_by = user.id
    row.submitted_at = _now()
    row.decided_by = None
    row.decided_at = None
    row.decision_note = None
    record_transition(db, INSTRUMENT_ASSESSMENT, row.id, before, "submitted", user.id)
    await db.flush()


async def decide(
    db: AsyncSession, row: ArchitectureAssessment, decision: str, note: str | None, user: User
) -> None:
    if row.status != "submitted":
        raise LifecycleError(409, "not_submitted", "This assessment is not waiting for a decision")
    items = (await items_of(db, [row.id]))[row.id]
    authors = {row.created_by, row.submitted_by, *(item.recorded_by for item in items)}
    if user.id in authors:
        raise LifecycleError(
            403, "not_independent", "An assessment is decided by somebody who did not prepare it"
        )
    if decision != "approved" and _text(note) is None:
        raise LifecycleError(422, "reason_required", "Give the conditions or the reason")
    if decision != "rejected":
        # An exception may have been withdrawn since the submission.
        for item in items:
            await _check_item(db, row, item)
        await _supersede_earlier(db, row, user)
    row.status = decision
    row.decided_by = user.id
    row.decided_at = _now()
    row.decision_note = _text(note)
    record_transition(
        db, INSTRUMENT_ASSESSMENT, row.id, "submitted", decision, user.id, reason=_text(note)
    )
    await db.flush()


async def _supersede_earlier(db: AsyncSession, row: ArchitectureAssessment, user: User) -> None:
    earlier = await db.execute(
        select(ArchitectureAssessment).where(
            ArchitectureAssessment.id != row.id,
            ArchitectureAssessment.kind == row.kind,
            ArchitectureAssessment.scope == row.scope,
            ArchitectureAssessment.subject_card_id.is_not_distinct_from(row.subject_card_id),
            ArchitectureAssessment.status.in_(("approved", "conditional")),
        )
    )
    for old in earlier.scalars().all():
        record_transition(db, INSTRUMENT_ASSESSMENT, old.id, old.status, "superseded", user.id)
        old.status = "superseded"
