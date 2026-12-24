"""The shared store of architecture assessment results (GovOrg, WP3.2).

One assessment has a kind, a scope, a date, the rule version applied and its
items; each item is a criterion, the card it is about and one of the five shared
results. What was not looked at is stored as *not assessed*, never left out.

``draft → submitted → reviewed → approved | conditional | rejected``; one that was
returned or rejected may be corrected and submitted again. Whoever wrote any part
of it can neither review nor decide it, and its reviewer cannot decide it.
Approving a new assessment with the same kind, subject and scope replaces the
earlier one, which is kept.

Helpers flush at most and never commit.

[FORK]
"""

from __future__ import annotations

import uuid
from collections import Counter
from collections.abc import Iterable

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.architecture_assessment import (
    ASSESSMENT_RESULTS,
    ArchitectureAssessment,
    ArchitectureAssessmentItem,
)
from app.models.card import Card
from app.models.governance_transition import INSTRUMENT_ASSESSMENT
from app.models.tech_standard import WAIVER_ACTIVE_STATUSES, StandardException
from app.models.user import User
from app.services import assessment_kinds, semantics
from app.services.assessment_governance import filled as _text
from app.services.assessment_governance import now as _now
from app.services.assessment_governance import require_independent, sign, signers
from app.services.capability_gaps import rule_version
from app.services.deployment_compliance import Found
from app.services.governance_transitions import LifecycleError, record_transition
from app.services.govorg_reports import evidence as dga
from app.services.govorg_reports.change import ALIGNMENT_CRITERIA, project_facts

EDITABLE = ("draft", "rejected")
DECISIONS = ("approved", "conditional", "rejected")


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
    db: AsyncSession,
    values: dict,
    subject: Card | None,
    user: User,
    related: Card | None = None,
) -> ArchitectureAssessment:
    if values["kind"] == "project_alignment" and (
        subject is None or subject.type != semantics.type_key("delivery")
    ):
        raise LifecycleError(422, "project_required", "An alignment assessment is about a project")
    related = assessment_kinds.check_subject(values["kind"], subject, related)
    if related is not None and subject is not None and str(related.id) < str(subject.id):
        # A pair is one subject, whichever of the two was chosen first.
        subject, related = related, subject
    row = ArchitectureAssessment(
        kind=values["kind"],
        title=_text(values["title"]),
        scope=_text(values["scope"]),
        as_of=values["as_of"],
        subject_card_id=subject.id if subject else None,
        related_card_id=related.id if related else None,
        recommendation=values.get("recommendation"),
        rule_version=await rule_version(db),
        status="draft",
        created_by=user.id,
        signatures=[],
    )
    _check(row)
    sign(row, "prepared", user)
    db.add(row)
    await db.flush()
    record_transition(db, INSTRUMENT_ASSESSMENT, row.id, None, "draft", user.id)
    return row


def _prepared(row: ArchitectureAssessment, user: User) -> None:
    """Whoever changes any part of it has prepared it."""
    if user.id not in signers(row):
        sign(row, "prepared", user)


async def create_from_check(
    db: AsyncSession, title: str, scope: str, found: Iterable[Found], user: User
) -> ArchitectureAssessment:
    """Record the standards check as it is now, one result per deployment, so it
    can be reviewed and approved. The check itself changes every day."""
    today = _now().date()
    values = {"kind": "standards", "title": title, "scope": scope, "as_of": today}
    row = await create(db, values, None, user)
    for order, use in enumerate(found):
        standard = use.standard
        named = " · ".join(
            part
            for part in (
                " ".join(p for p in (use.product.name, use.use.version) if p),
                use.use.role,
                ", ".join(sorted(use.use.environments)),
            )
            if part
        )
        against = f"{standard.name} ({standard.status})" if standard else use.verdict.reason
        db.add(
            ArchitectureAssessmentItem(
                assessment_id=row.id,
                sort_order=order,
                criterion=named[:300],
                card_id=use.asset.id,
                result=use.verdict.result,
                exception_id=use.verdict.waiver.id if use.verdict.waiver else None,
                evidence=f"Standards check {today.isoformat()}: {against or 'excluded by scope'}",
                recorded_by=user.id,
            )
        )
    await db.flush()
    return row


async def update(db: AsyncSession, row: ArchitectureAssessment, values: dict, user: User) -> None:
    _require_editable(row)
    _prepared(row, user)
    for key in ("title", "scope"):
        if key in values:
            setattr(row, key, _text(values[key]))
    if "recommendation" in values:
        row.recommendation = values["recommendation"]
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
    _prepared(row, user)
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


async def set_requirements(
    db: AsyncSession, row: ArchitectureAssessment, criteria: list[str], values: dict, user: User
) -> None:
    """Record one answer for several source requirements of an evidence pack."""
    if row.kind != dga.KIND:
        raise LifecycleError(422, "not_a_pack", "This assessment is not an evidence pack")
    order = {key: at for at, key in enumerate(dga.requirements())}
    unknown = [key for key in criteria if key not in order]
    if unknown:
        raise LifecycleError(
            422, "unknown_requirement", f"Not a source requirement: {', '.join(unknown[:5])}"
        )
    held = {i.criterion: i for i in (await items_of(db, [row.id]))[row.id]}
    for key in dict.fromkeys(criteria):
        await save_item(
            db,
            row,
            held.get(key),
            {**values, "criterion": key, "sort_order": order[key]},
            user,
        )


async def _check_item(
    db: AsyncSession, row: ArchitectureAssessment, item: ArchitectureAssessmentItem
) -> None:
    if row.kind == dga.KIND:
        await _check_requirement(db, item)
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
        or exception.status not in WAIVER_ACTIVE_STATUSES
        or exception.card_id is None
        or exception.card_id != item.card_id
        or exception.expiry_date is None
        or exception.expiry_date < row.as_of
    ):
        raise LifecycleError(
            422,
            "exception_required",
            f"“{item.criterion}” needs an approved exception for the same card, "
            "valid on the assessment date",
        )


async def _check_requirement(db: AsyncSession, item: ArchitectureAssessmentItem) -> None:
    """A requirement is met by an approved card, never by the mapping alone."""
    if item.criterion not in dga.requirements():
        raise LifecycleError(
            422, "unknown_requirement", f"Not a source requirement: {item.criterion}"
        )
    if item.result == "approved_exception" and item.exception_id is None:
        raise LifecycleError(422, "exception_required", "Name the approved exception")
    if item.result != "compliant":
        return
    artifact = await db.get(Card, item.card_id) if item.card_id else None
    if artifact is None or artifact.status != "ACTIVE" or artifact.approval_status != "APPROVED":
        raise LifecycleError(
            422, "artifact_required", f"“{item.criterion}” needs an approved card as its evidence"
        )


async def delete_item(
    db: AsyncSession, row: ArchitectureAssessment, item: ArchitectureAssessmentItem, user: User
) -> None:
    _require_editable(row)
    _prepared(row, user)
    await db.delete(item)
    await db.flush()


async def _check_alignment(
    db: AsyncSession, row: ArchitectureAssessment, items: list[ArchitectureAssessmentItem]
) -> None:
    """Every criterion is answered, and nothing is called aligned that the
    repository does not record (FC05-01)."""
    given = {item.criterion for item in items}
    aligned = {item.criterion for item in items if item.result == "compliant"}
    missing = [key for key in ALIGNMENT_CRITERIA if key not in given]
    if missing:
        raise LifecycleError(
            422, "criteria_missing", f"Not answered: {', '.join(missing)}. Use “not assessed”"
        )
    if row.subject_card_id is None:
        raise LifecycleError(422, "project_required", "An alignment assessment is about a project")
    traced, changes = await project_facts(db, row.subject_card_id)
    if "strategy_trace" in aligned and not traced:
        raise LifecycleError(
            422, "no_trace", "The project is not linked to an objective, directly or by initiative"
        )
    if "target_change" in aligned and not changes:
        raise LifecycleError(
            422, "no_change", "The project has no Changes link; using a card delivers nothing"
        )


async def submit(db: AsyncSession, row: ArchitectureAssessment, user: User) -> None:
    _require_editable(row)
    items = (await items_of(db, [row.id]))[row.id]
    if not items:
        raise LifecycleError(422, "no_items", "Add at least one result before submitting")
    for item in items:
        await _check_item(db, row, item)
    if row.kind == "project_alignment":
        await _check_alignment(db, row, items)
    await assessment_kinds.check(db, row, items)
    before, row.status = row.status, "submitted"
    row.rule_version = await rule_version(db)
    row.submitted_by = user.id
    row.submitted_at = _now()
    row.decided_by = None
    row.decided_at = None
    row.decision_note = None
    row.reviewed_by = row.reviewed_at = row.review_note = None
    sign(row, "submitted", user)
    record_transition(db, INSTRUMENT_ASSESSMENT, row.id, before, "submitted", user.id)
    await db.flush()


def _authors(
    row: ArchitectureAssessment, items: Iterable[ArchitectureAssessmentItem]
) -> set[uuid.UUID | None]:
    wrote = {
        uuid.UUID(s["user_id"])
        for s in row.signatures or []
        if s.get("step") in ("prepared", "submitted") and s.get("user_id")
    }
    return {row.created_by, row.submitted_by, *wrote, *(item.recorded_by for item in items)}


async def review(
    db: AsyncSession, row: ArchitectureAssessment, accept: bool, note: str | None, user: User
) -> None:
    if row.status != "submitted":
        raise LifecycleError(409, "not_submitted", "This assessment is not waiting for a review")
    items = (await items_of(db, [row.id]))[row.id]
    require_independent(
        user,
        _authors(row, items),
        "An assessment is reviewed by somebody who did not prepare it",
    )
    if not accept and _text(note) is None:
        raise LifecycleError(422, "reason_required", "Say why the assessment is returned")
    row.status = "reviewed" if accept else "draft"
    row.review_note = _text(note)
    if accept:
        row.reviewed_by = user.id
        row.reviewed_at = _now()
        sign(row, "reviewed", user)
    record_transition(
        db, INSTRUMENT_ASSESSMENT, row.id, "submitted", row.status, user.id, reason=_text(note)
    )
    await db.flush()


async def decide(
    db: AsyncSession, row: ArchitectureAssessment, decision: str, note: str | None, user: User
) -> None:
    if row.status != "reviewed":
        raise LifecycleError(409, "not_reviewed", "This assessment is not waiting for a decision")
    items = (await items_of(db, [row.id]))[row.id]
    require_independent(
        user,
        (row.reviewed_by, *_authors(row, items)),
        "An assessment is decided by somebody who neither prepared nor reviewed it",
    )
    if decision != "approved" and _text(note) is None:
        raise LifecycleError(422, "reason_required", "Give the conditions or the reason")
    if (
        decision == "approved"
        and row.kind == "project_alignment"
        and any(item.result in ("non_compliant", "not_assessed") for item in items)
    ):
        raise LifecycleError(
            409,
            "unresolved_findings",
            "A criterion is not aligned or not assessed; approve with conditions or reject",
        )
    if decision == "approved" and assessment_kinds.is_open(row, items):
        raise LifecycleError(
            409,
            "unresolved_findings",
            "A criterion is not met or not assessed; approve with conditions or reject",
        )
    if decision != "rejected":
        await assessment_kinds.check(db, row, items)
        # An exception may have been withdrawn since the submission.
        for item in items:
            await _check_item(db, row, item)
        await _supersede_earlier(db, row, user)
    row.status = decision
    row.decided_by = user.id
    row.decided_at = _now()
    row.decision_note = _text(note)
    sign(row, decision, user)
    record_transition(
        db, INSTRUMENT_ASSESSMENT, row.id, "reviewed", decision, user.id, reason=_text(note)
    )
    await db.flush()


async def _supersede_earlier(db: AsyncSession, row: ArchitectureAssessment, user: User) -> None:
    earlier = await db.execute(
        select(ArchitectureAssessment).where(
            ArchitectureAssessment.id != row.id,
            ArchitectureAssessment.kind == row.kind,
            ArchitectureAssessment.scope == row.scope,
            ArchitectureAssessment.subject_card_id.is_not_distinct_from(row.subject_card_id),
            ArchitectureAssessment.related_card_id.is_not_distinct_from(row.related_card_id),
            ArchitectureAssessment.status.in_(("approved", "conditional")),
        )
    )
    for old in earlier.scalars().all():
        record_transition(db, INSTRUMENT_ASSESSMENT, old.id, old.status, "superseded", user.id)
        old.status = "superseded"
