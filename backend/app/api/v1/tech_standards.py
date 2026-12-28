"""Technology Standards catalogue + exception register API (Wave 2 #5).

A clean, separate catalogue from the principle-linked ``standards`` table. See
``app.models.tech_standard`` for the data model.

[FORK FEATURE]
"""

from __future__ import annotations

import uuid
from collections.abc import Iterable
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.database import get_db
from app.models.card import Card
from app.models.governance_transition import INSTRUMENT_EXCEPTION
from app.models.tech_standard import (
    GOVORG_CLASSIFICATIONS,
    STANDARD_CATEGORIES,
    STANDARD_MANDATES,
    STANDARD_STATUSES,
    WAIVER_ACTIVE_STATUSES,
    StandardApplicability,
    StandardException,
    TechStandard,
)
from app.models.user import User
from app.services import (
    audit_log,
    governance_transitions,
    risk_governance,
    semantics,
    standard_scope,
)
from app.services.card_read_scope import CardReadScope, require_card_readable
from app.services.deployment_compliance import CATEGORY_FIELD, classification
from app.services.permission_service import PermissionService
from app.services.tech_standards_scan import scan_with_assessment, standard_usage_persists

router = APIRouter(prefix="/tech-standards", tags=["tech-standards"])


# --------------------------------------------------------------------------- #
# Schemas                                                                      #
# --------------------------------------------------------------------------- #
class StandardCreate(BaseModel):
    name: str = Field(min_length=1, max_length=300)
    category: str = "technology"
    # Not given: allowed on the radar scale, not assessed on the GovOrg one.
    status: str | None = None
    description: str | None = None
    rationale: str | None = None
    replacement_id: uuid.UUID | None = None
    owner_id: uuid.UUID | None = None
    sort_order: int = 0
    # NORA TRM metadata (noraPlan.md WP1.3)
    standard_body: str | None = Field(default=None, max_length=200)
    mandate: str = "recommended"
    review_date: date | None = None
    spec_url: str | None = Field(default=None, max_length=500)
    trm_code: str | None = Field(default=None, max_length=50)
    tech_category_id: uuid.UUID | None = None


class StandardUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=300)
    category: str | None = None
    status: str | None = None
    description: str | None = None
    rationale: str | None = None
    replacement_id: uuid.UUID | None = None
    owner_id: uuid.UUID | None = None
    sort_order: int | None = None
    # NORA TRM metadata (noraPlan.md WP1.3)
    standard_body: str | None = Field(default=None, max_length=200)
    mandate: str | None = None
    review_date: date | None = None
    spec_url: str | None = Field(default=None, max_length=500)
    trm_code: str | None = Field(default=None, max_length=50)
    tech_category_id: uuid.UUID | None = None


class ScopeRow(BaseModel):
    """Where a standard applies on a GovOrg workspace (FC05-11)."""

    product_id: uuid.UUID | None = None
    product_category: str | None = Field(default=None, max_length=60)
    version_from: str | None = Field(default=None, max_length=60)
    version_to: str | None = Field(default=None, max_length=60)
    usage_role: str | None = Field(default=None, max_length=60)
    environment: str | None = Field(default=None, max_length=60)
    valid_from: date | None = None
    valid_to: date | None = None
    excluded: bool = False


class ScopeUpdate(BaseModel):
    scopes: list[ScopeRow] = Field(max_length=200)


class ExceptionCreate(BaseModel):
    card_id: uuid.UUID | None = None
    initiative_id: uuid.UUID | None = None
    # GovOrg only: what the waiver is limited to.
    product_id: uuid.UUID | None = None
    product_version: str | None = Field(default=None, max_length=60)
    usage_role: str | None = Field(default=None, max_length=60)
    environment: str | None = Field(default=None, max_length=60)
    justification: str | None = None
    compensating_controls: str | None = None
    expiry_date: date | None = None


class EvidenceRef(BaseModel):
    kind: str = Field(pattern="^(document|attachment)$")
    id: uuid.UUID


class RemediationSubmit(BaseModel):
    evidence: str = Field(min_length=1, max_length=10000)
    # Documents / file attachments of the exception's card (I-32).
    evidence_refs: list[EvidenceRef] = Field(default_factory=list, max_length=20)


class VerifierAttestation(BaseModel):
    """What the independent verifier examined and why it shows remediation (I-36)."""

    examined: str = Field(default="", max_length=5000)
    demonstrates: str = Field(default="", max_length=5000)
    confirmed: bool = False


class RemediationVerify(BaseModel):
    outcome: str = Field(pattern="^(verified|returned)$")
    note: str | None = Field(default=None, max_length=5000)
    attestation: VerifierAttestation | None = None


class ExceptionWithdraw(BaseModel):
    reason: str = Field(min_length=1, max_length=5000)


class ExceptionUpdate(BaseModel):
    card_id: uuid.UUID | None = None
    initiative_id: uuid.UUID | None = None
    product_id: uuid.UUID | None = None
    product_version: str | None = Field(default=None, max_length=60)
    usage_role: str | None = Field(default=None, max_length=60)
    environment: str | None = Field(default=None, max_length=60)
    justification: str | None = None
    compensating_controls: str | None = None
    expiry_date: date | None = None
    # Required when an approved exception's expiry changes (I-35).
    expiry_reason: str | None = Field(default=None, max_length=2000)


# --------------------------------------------------------------------------- #
# Serialisation                                                                #
# --------------------------------------------------------------------------- #
def _standard_dict(s: TechStandard, cards: dict[uuid.UUID, dict] | None = None) -> dict:
    return {
        "id": str(s.id),
        "name": s.name,
        "category": s.category,
        "status": s.status,
        "description": s.description,
        "rationale": s.rationale,
        "replacement_id": str(s.replacement_id) if s.replacement_id else None,
        "owner_id": str(s.owner_id) if s.owner_id else None,
        "sort_order": s.sort_order,
        "standard_body": s.standard_body,
        "mandate": s.mandate,
        "review_date": s.review_date.isoformat() if s.review_date else None,
        "spec_url": s.spec_url,
        "trm_code": s.trm_code,
        # A category the reader may not see is redacted, name and id (D-30).
        "tech_category_id": (
            str(s.tech_category_id) if s.tech_category_id in (cards or {}) else None
        ),
        "tech_category": (cards or {}).get(s.tech_category_id) if s.tech_category_id else None,
    }


def _exception_dict(
    e: StandardException, cards: dict[uuid.UUID, dict], *, show_text: bool = True
) -> dict:
    def brief(cid: uuid.UUID | None) -> dict | None:
        return cards.get(cid) if cid else None

    # Past expiry and still relying on the waiver: shown as expired while only
    # approved; a submitted remediation keeps its own status and says so.
    past_expiry = bool(
        e.expiry_date and e.expiry_date < date.today() and e.status in WAIVER_ACTIVE_STATUSES
    )
    expired = past_expiry and e.status == "approved"
    return {
        "id": str(e.id),
        "standard_id": str(e.standard_id),
        "card": brief(e.card_id),
        "initiative": brief(e.initiative_id),
        "product": brief(e.product_id),
        "product_version": e.product_version,
        "usage_role": e.usage_role,
        "environment": e.environment,
        "justification": e.justification,
        "compensating_controls": e.compensating_controls,
        "status": "expired" if expired else e.status,
        "expiry_date": e.expiry_date.isoformat() if e.expiry_date else None,
        "approver_id": str(e.approver_id) if e.approver_id else None,
        # Latest approve / reject; null for decisions taken before it was kept.
        "decided_at": e.decided_at.isoformat() if e.decided_at else None,
        "past_expiry": past_expiry,
        "created_by": str(e.created_by) if e.created_by else None,
        # Remediation and withdrawal (D-40); null on records that never had them.
        # The lifecycle free text is confidential to the people who act on the
        # exception (I-33); others see that it exists, not what it says.
        "remediation_evidence": e.remediation_evidence if show_text else None,
        # Card documents / files cited as evidence, with their names at submission.
        "remediation_evidence_refs": (e.remediation_evidence_refs or []) if show_text else [],
        "remediation_submitted_by": (
            str(e.remediation_submitted_by) if e.remediation_submitted_by else None
        ),
        "remediation_submitted_at": _iso(e.remediation_submitted_at),
        "remediation_verified_by": (
            str(e.remediation_verified_by) if e.remediation_verified_by else None
        ),
        "remediation_verified_at": _iso(e.remediation_verified_at),
        "withdrawn_at": _iso(e.withdrawn_at),
        "withdrawal_reason": e.withdrawal_reason if show_text else None,
        "lifecycle_text_withheld": not show_text
        and bool(
            e.remediation_evidence
            or e.withdrawal_reason
            or e.remediation_evidence_refs
            or e.remediation_attestation
        ),
        # How a verified remediation was confirmed: rule_check / attested (I-32).
        "remediation_verification_basis": e.remediation_verification_basis,
        # The verifier's attestation where the scan could not assess (I-36).
        "remediation_attestation": e.remediation_attestation if show_text else None,
    }


async def _text_reader(db: AsyncSession, user: User):
    """Whether ``user`` may read an exception's lifecycle free text (I-33)."""
    privileged = await PermissionService.check_permission(
        db, user, "tech_standards.manage"
    ) or await PermissionService.check_permission(db, user, "tech_standards.approve_exception")
    return lambda e: governance_transitions.may_read_lifecycle_text(
        e, user.id, privileged=privileged
    )


def _iso(moment) -> str | None:
    return moment.isoformat() if moment else None


def _lifecycle_http(err: governance_transitions.LifecycleError) -> HTTPException:
    return HTTPException(status_code=err.status, detail={"code": err.code, "message": str(err)})


async def _card_brief_map(
    db: AsyncSession, ids: Iterable[uuid.UUID | None], read_scope: CardReadScope
) -> dict[uuid.UUID, dict]:
    """Briefs of the readable cards among ``ids``; a hidden card is simply absent."""
    known = {i for i in ids if i}
    if not known:
        return {}
    res = await db.execute(
        select(Card.id, Card.name, Card.type).where(
            Card.id.in_(known), *read_scope.where(Card, mode="module")
        )
    )
    return {row[0]: {"id": str(row[0]), "name": row[1], "type": row[2]} for row in res.all()}


async def _get_standard(db: AsyncSession, sid: uuid.UUID) -> TechStandard:
    res = await db.execute(select(TechStandard).where(TechStandard.id == sid))
    s = res.scalar_one_or_none()
    if s is None:
        raise HTTPException(status_code=404, detail="Standard not found")
    return s


async def _get_exception(
    db: AsyncSession, eid: uuid.UUID, read_scope: CardReadScope
) -> StandardException:
    """The exception, or 404 — also when it is about a card hidden from the reader.

    An exception exists for exactly one card and its justification names it,
    so it is omitted rather than redacted (decision D-30). The row is untouched.
    """
    res = await db.execute(select(StandardException).where(StandardException.id == eid))
    e = res.scalar_one_or_none()
    if e is None or await read_scope.hidden_card_ids(db, {e.card_id}, mode="module"):
        raise HTTPException(status_code=404, detail="Exception not found")
    return e


async def _visible_exceptions(
    db: AsyncSession, exceptions: list[StandardException], read_scope: CardReadScope
) -> list[StandardException]:
    """Drop exceptions about hidden cards (D-30)."""
    hidden = await read_scope.hidden_card_ids(
        db, {e.card_id for e in exceptions if e.card_id}, mode="module"
    )
    return [e for e in exceptions if e.card_id not in hidden]


async def _keep_hidden_links(
    db: AsyncSession, data: dict, current: dict, read_scope: CardReadScope
) -> None:
    """An explicit null for a link the reader was shown redacted keeps the link."""
    for key, value in list(data.items()):
        if value is None and current.get(key) is not None:
            if await read_scope.hidden_card_ids(db, {current[key]}, mode="module"):
                data.pop(key)


def _statuses() -> tuple[str, ...]:
    """The classification list of this metamodel."""
    return GOVORG_CLASSIFICATIONS if semantics.is_govorg() else STANDARD_STATUSES


def _default_status() -> str:
    return "not_assessed" if semantics.is_govorg() else "allowed"


def _require_govorg() -> None:
    if not semantics.is_govorg():
        raise HTTPException(404, "Standards have no product scope in this metamodel")


#: What decides which use a waiver covers; fixed once somebody has decided it.
_WAIVER_SCOPE = ("card_id", "product_id", "product_version", "usage_role", "environment")


async def _check_waiver_scope(db: AsyncSession, data: dict, read_scope: CardReadScope) -> None:
    limits = {k: data.get(k) for k in _WAIVER_SCOPE[1:]}
    if not any(limits.values()):
        return
    _require_govorg()
    await standard_scope.check_values(db, limits, read_scope)


def _validate(category: str | None, status: str | None, mandate: str | None = None) -> None:
    if category is not None and category not in STANDARD_CATEGORIES:
        raise HTTPException(status_code=400, detail=f"Invalid category: {category}")
    if status is not None and status not in _statuses():
        raise HTTPException(status_code=400, detail=f"Invalid status: {status}")
    if mandate is not None and mandate not in STANDARD_MANDATES:
        raise HTTPException(status_code=400, detail=f"Invalid mandate: {mandate}")


# --------------------------------------------------------------------------- #
# Standards CRUD                                                               #
# --------------------------------------------------------------------------- #
@router.get("")
async def list_standards(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
    category: str | None = Query(None),
    status: str | None = Query(None),
):
    await PermissionService.require_permission(db, user, "tech_standards.view")
    stmt = select(TechStandard).order_by(TechStandard.sort_order, TechStandard.name)
    if category:
        stmt = stmt.where(TechStandard.category == category)
    if status:
        stmt = stmt.where(TechStandard.status == status)
    res = await db.execute(stmt)
    standards = list(res.scalars().all())
    cards = await _card_brief_map(
        db, {s.tech_category_id for s in standards}, await CardReadScope.load(db, user)
    )
    return [_standard_dict(s, cards) for s in standards]


@router.post("", status_code=201)
async def create_standard(
    body: StandardCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "tech_standards.manage")
    _validate(body.category, body.status, body.mandate)
    if body.tech_category_id:
        await require_card_readable(db, user, body.tech_category_id, mode="module")
    s = TechStandard(**{**body.model_dump(), "status": body.status or _default_status()})
    db.add(s)
    await db.commit()
    await db.refresh(s)
    cards = await _card_brief_map(db, {s.tech_category_id}, await CardReadScope.load(db, user))
    return _standard_dict(s, cards)


async def _radar_categories(
    db: AsyncSession, standards: list[TechStandard], read_scope: CardReadScope
) -> tuple[dict[uuid.UUID, list[str]], list[dict]]:
    """Where each standard sits on the radar. On a GovOrg workspace that is the
    category of the products in its scope, so it may sit in several; one without
    a scope sits under ``other``."""
    if not semantics.is_govorg():
        return {s.id: [s.category] for s in standards}, []
    options = (await standard_scope.options(db))["categories"]
    known = {o["key"] for o in options}
    # Under ``other`` for the caller as well when the product is hidden from them.
    rows = await db.execute(
        select(
            StandardApplicability.standard_id,
            StandardApplicability.product_category,
            Card.attributes[CATEGORY_FIELD].astext,
        )
        .outerjoin(
            Card,
            and_(
                Card.id == StandardApplicability.product_id,
                *read_scope.where(Card, mode="module"),
            ),
        )
        .where(StandardApplicability.excluded.is_(False))
    )
    found: dict[uuid.UUID, set[str]] = {}
    for sid, category, of_product in rows.all():
        cat = category or of_product
        if cat in known:
            found.setdefault(sid, set()).add(cat)
    if "other" not in known:
        options = [*options, {"key": "other", "label": "Other", "translations": {"ar": "أخرى"}}]
    return {s.id: sorted(found.get(s.id, {"other"})) for s in standards}, options


@router.get("/radar")
async def radar(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Radar / heatmap matrix: standards grouped by category × adoption status,
    plus open-exception counts per standard."""
    await PermissionService.require_permission(db, user, "tech_standards.view")
    res = await db.execute(select(TechStandard).order_by(TechStandard.name))
    standards = list(res.scalars().all())
    read_scope = await CardReadScope.load(db, user)
    cat_cards = await _card_brief_map(db, {s.tech_category_id for s in standards}, read_scope)

    # Open (approved + non-expired, or requested) exception counts per standard.
    # Exceptions about hidden cards are not counted (D-30).
    eres = await db.execute(
        select(
            StandardException.standard_id,
            StandardException.status,
            StandardException.expiry_date,
            StandardException.card_id,
        )
    )
    exc_rows = eres.all()
    hidden = await read_scope.hidden_card_ids(
        db, {cid for *_, cid in exc_rows if cid}, mode="module"
    )
    open_exc: dict[uuid.UUID, int] = {}
    for sid, status, expiry, cid in exc_rows:
        if cid in hidden:
            continue
        is_open = status == "requested" or (
            status in WAIVER_ACTIVE_STATUSES and (expiry is None or expiry >= date.today())
        )
        if is_open:
            open_exc[sid] = open_exc.get(sid, 0) + 1

    statuses = _statuses()
    placed, options = await _radar_categories(db, standards, read_scope)
    categories = [o["key"] for o in options] if options else list(STANDARD_CATEGORIES)
    matrix: dict[str, dict[str, list[dict]]] = {
        cat: {st: [] for st in statuses} for cat in categories
    }
    by_status: dict[str, int] = {st: 0 for st in statuses}
    for s in standards:
        st = s.status if s.status in by_status else _default_status()
        row = {**_standard_dict(s, cat_cards), "open_exceptions": open_exc.get(s.id, 0)}
        for cat in placed[s.id]:
            matrix[cat if cat in matrix else "other"][st].append(row)
        by_status[st] += 1

    return {
        "categories": categories,
        "category_options": options,
        "statuses": list(statuses),
        "matrix": matrix,
        "summary": {
            "total": len(standards),
            "by_status": by_status,
            "open_exceptions": sum(open_exc.values()),
        },
    }


@router.get("/compliance-scan")
async def compliance_scan(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Flag cards using a sunset/prohibited standard without an active waiver.

    On a GovOrg workspace every actual use of a technology product is judged and
    listed (``deployments``), what was not assessed included.

    Walks Application → ITComponent → TechCategory ← TechStandard and returns
    one row per (card, violated standard), marking rows waived by an approved,
    non-expired exception. ``assessment`` (additive) says whether anything was
    assessed at all, so an empty population is not read as compliance.
    """
    await PermissionService.require_permission(db, user, "tech_standards.view")
    read_scope = await CardReadScope.load(db, user)
    result = await scan_with_assessment(db, read_scope=read_scope)
    if semantics.is_govorg():
        # What POST /architecture-assessments/from-standards-check will accept.
        result["can_record"] = read_scope.is_unrestricted(
            mode="module"
        ) and await PermissionService.holds_explicitly(db, user, "assessments.manage")
    return result


@router.get("/exceptions")
async def list_exceptions(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
    status: str | None = Query(None),
):
    await PermissionService.require_permission(db, user, "tech_standards.view")
    stmt = select(StandardException).order_by(StandardException.created_at.desc())
    if status:
        stmt = stmt.where(StandardException.status == status)
    res = await db.execute(stmt)
    read_scope = await CardReadScope.load(db, user)
    exceptions = await _visible_exceptions(db, list(res.scalars().all()), read_scope)
    cards = await _card_brief_map(
        db,
        {e.card_id for e in exceptions}
        | {e.initiative_id for e in exceptions}
        | {e.product_id for e in exceptions},
        read_scope,
    )
    readable = await _text_reader(db, user)
    sees_risks = await PermissionService.check_permission(db, user, "risks.view")
    levels = (
        await risk_governance.open_levels(db, "exception", [e.id for e in exceptions])
        if sees_risks
        else {}
    )
    return [
        {
            **_exception_dict(e, cards, show_text=readable(e)),
            "risk_level": levels.get(e.id),
            "risks_withheld": not sees_risks,
        }
        for e in exceptions
    ]


@router.get("/scope-options")
async def scope_options(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """The categories, usage roles and environments a scope chooses from."""
    await PermissionService.require_permission(db, user, "tech_standards.view")
    _require_govorg()
    return await standard_scope.options(db)


@router.get("/for-product/{card_id}")
async def standards_of_product(
    card_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """The GovOrg classification of a technology product, read from the standards."""
    await PermissionService.require_permission(db, user, "tech_standards.view")
    _require_govorg()
    await require_card_readable(db, user, card_id, mode="module")
    card = await db.get(Card, card_id)
    if card is None or card.type != semantics.type_key("technology_product"):
        raise HTTPException(404, "Technology product not found")
    return await classification(db, card)


@router.get("/{standard_id}/scopes")
async def get_standard_scopes(
    standard_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "tech_standards.view")
    _require_govorg()
    await _get_standard(db, standard_id)
    return await _scope_rows(db, standard_id, await CardReadScope.load(db, user))


@router.put("/{standard_id}/scopes")
async def set_standard_scopes(
    standard_id: uuid.UUID,
    body: ScopeUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Say where the standard applies. Every use outside it stays not assessed."""
    await PermissionService.require_permission(db, user, "tech_standards.manage")
    _require_govorg()
    await _get_standard(db, standard_id)
    read_scope = await CardReadScope.load(db, user)
    await standard_scope.replace_scopes(
        db, standard_id, [row.model_dump() for row in body.scopes], read_scope
    )
    await db.commit()
    return await _scope_rows(db, standard_id, read_scope)


async def _scope_rows(
    db: AsyncSession, standard_id: uuid.UUID, read_scope: CardReadScope
) -> list[dict]:
    """The scopes, without those about a product hidden from the reader."""
    rows = await db.execute(
        select(StandardApplicability)
        .where(StandardApplicability.standard_id == standard_id)
        .order_by(StandardApplicability.created_at, StandardApplicability.id)
    )
    scopes = list(rows.scalars().all())
    cards = await _card_brief_map(db, {s.product_id for s in scopes}, read_scope)
    return [
        standard_scope.scope_row(s, cards)
        for s in scopes
        if s.product_id is None or s.product_id in cards
    ]


@router.get("/{standard_id}")
async def get_standard(
    standard_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "tech_standards.view")
    s = await _get_standard(db, standard_id)
    eres = await db.execute(
        select(StandardException)
        .where(StandardException.standard_id == standard_id)
        .order_by(StandardException.created_at.desc())
    )
    read_scope = await CardReadScope.load(db, user)
    exceptions = await _visible_exceptions(db, list(eres.scalars().all()), read_scope)
    cards = await _card_brief_map(
        db,
        {e.card_id for e in exceptions}
        | {e.initiative_id for e in exceptions}
        | {e.product_id for e in exceptions}
        | {s.tech_category_id},
        read_scope,
    )
    readable = await _text_reader(db, user)
    return {
        **_standard_dict(s, cards),
        "exceptions": [_exception_dict(e, cards, show_text=readable(e)) for e in exceptions],
    }


@router.patch("/{standard_id}")
async def update_standard(
    standard_id: uuid.UUID,
    body: StandardUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "tech_standards.manage")
    s = await _get_standard(db, standard_id)
    read_scope = await CardReadScope.load(db, user)
    data = body.model_dump(exclude_unset=True)
    _validate(data.get("category"), data.get("status"), data.get("mandate"))
    await _keep_hidden_links(db, data, {"tech_category_id": s.tech_category_id}, read_scope)
    if data.get("tech_category_id"):
        await require_card_readable(db, user, data["tech_category_id"], mode="module")
    for key, value in data.items():
        setattr(s, key, value)
    await db.commit()
    await db.refresh(s)
    return _standard_dict(s, await _card_brief_map(db, {s.tech_category_id}, read_scope))


@router.delete("/{standard_id}", status_code=204)
async def delete_standard(
    standard_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "tech_standards.manage")
    s = await _get_standard(db, standard_id)
    # The cascade would hard-delete decided exceptions, which only an audited
    # administrative correction may do (D-40, I-28).
    decided = await db.scalar(
        select(StandardException.id)
        .where(StandardException.standard_id == s.id, StandardException.status != "requested")
        .limit(1)
    )
    if decided is not None:
        raise HTTPException(
            status_code=409,
            detail={
                "code": "exceptions_have_lifecycle",
                "message": "This standard has decided exceptions; withdraw or keep them instead",
            },
        )
    # Pending requests go with the standard; their risk links go with them (D-42.4).
    pending = await db.scalars(
        select(StandardException.id).where(StandardException.standard_id == s.id)
    )
    for exc_id in list(pending):
        await risk_governance.remove_record_links(db, "exception", exc_id, user.id)
    await db.delete(s)
    await db.commit()


# --------------------------------------------------------------------------- #
# Exception register                                                          #
# --------------------------------------------------------------------------- #
@router.post("/{standard_id}/exceptions", status_code=201)
async def create_exception(
    standard_id: uuid.UUID,
    body: ExceptionCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "tech_standards.manage")
    await _get_standard(db, standard_id)
    for cid in (body.card_id, body.initiative_id):
        if cid:
            await require_card_readable(db, user, cid, mode="module")
    await _check_waiver_scope(db, body.model_dump(), await CardReadScope.load(db, user))
    exc = StandardException(
        standard_id=standard_id,
        status="requested",
        created_by=user.id,
        **body.model_dump(),
    )
    db.add(exc)
    await db.flush()
    governance_transitions.record_transition(
        db, INSTRUMENT_EXCEPTION, exc.id, None, exc.status, user.id
    )
    await db.commit()
    await db.refresh(exc)
    cards = await _card_brief_map(
        db, {exc.card_id, exc.initiative_id, exc.product_id}, await CardReadScope.load(db, user)
    )
    return _exception_dict(exc, cards)


@router.patch("/exceptions/{exception_id}")
async def update_exception(
    exception_id: uuid.UUID,
    body: ExceptionUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "tech_standards.manage")
    read_scope = await CardReadScope.load(db, user)
    exc = await _get_exception(db, exception_id, read_scope)
    data = body.model_dump(exclude_unset=True)
    await _keep_hidden_links(
        db,
        data,
        {
            "initiative_id": exc.initiative_id,
            "card_id": exc.card_id,
            "product_id": exc.product_id,
        },
        read_scope,
    )
    for key in ("card_id", "initiative_id"):
        if data.get(key):
            await require_card_readable(db, user, data[key], mode="module")
    if semantics.is_govorg() and exc.status != "requested":
        if any(key in data and data[key] != getattr(exc, key) for key in _WAIVER_SCOPE):
            # The approval was given for exactly this use.
            raise HTTPException(
                409,
                {
                    "code": "scope_decided",
                    "message": "The scope was decided. Request a new exception for another use",
                },
            )
    await _check_waiver_scope(db, data, read_scope)
    expiry_reason = data.pop("expiry_reason", None)
    if "expiry_date" in data:
        # An approved expiry is changed only as a recorded lifecycle event (I-35).
        try:
            governance_transitions.change_expiry(
                db, exc, data.pop("expiry_date"), expiry_reason, user.id
            )
        except governance_transitions.LifecycleError as err:
            raise _lifecycle_http(err) from err
    for key, value in data.items():
        setattr(exc, key, value)
    await db.commit()
    await db.refresh(exc)
    cards = await _card_brief_map(db, {exc.card_id, exc.initiative_id, exc.product_id}, read_scope)
    return _exception_dict(exc, cards)


@router.post("/exceptions/{exception_id}/decision")
async def decide_exception(
    exception_id: uuid.UUID,
    action: str = Query(..., pattern="^(approve|reject)$"),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Approve or reject an exception request (separate approver permission)."""
    await PermissionService.require_permission(db, user, "tech_standards.approve_exception")
    read_scope = await CardReadScope.load(db, user)
    exc = await _get_exception(db, exception_id, read_scope)
    if exc.status not in ("requested", "approved", "rejected"):
        raise HTTPException(status_code=400, detail=f"Cannot decide on status {exc.status}")
    # Independence (FR-03): the requester may not approve their own waiver,
    # administrators included. Withdrawing it by rejection stays open to them.
    if action == "approve" and exc.created_by is not None and exc.created_by == user.id:
        raise HTTPException(
            status_code=403,
            detail={
                "code": "self_approval",
                "message": "The requester of an exception cannot approve it",
            },
        )
    try:
        governance_transitions.decide_exception(db, exc, action, user.id)
    except governance_transitions.LifecycleError as err:
        raise _lifecycle_http(err) from err
    await db.commit()
    await db.refresh(exc)
    cards = await _card_brief_map(db, {exc.card_id, exc.initiative_id, exc.product_id}, read_scope)
    return _exception_dict(exc, cards)


@router.get("/exceptions/{exception_id}/transitions")
async def exception_transitions(
    exception_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """The exception's recorded status history (D-34); empty before Batch 3.2.

    Every status move, time and actor is listed; the free-text reasons
    (evidence, return notes, withdrawal reasons) only to the requester and to
    holders of ``tech_standards.manage`` / ``approve_exception`` (I-33)."""
    await PermissionService.require_permission(db, user, "tech_standards.view")
    exc = await _get_exception(db, exception_id, await CardReadScope.load(db, user))
    history = await governance_transitions.transition_history(
        db,
        INSTRUMENT_EXCEPTION,
        exc.id,
        withhold_reason=not (await _text_reader(db, user))(exc),
    )
    return governance_transitions.history_payload(history)


@router.post("/exceptions/{exception_id}/remediation")
async def submit_remediation(
    exception_id: uuid.UUID,
    body: RemediationSubmit,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Submit remediation evidence for an approved exception (D-40)."""
    await PermissionService.require_permission(db, user, "tech_standards.manage")
    read_scope = await CardReadScope.load(db, user)
    exc = await _get_exception(db, exception_id, read_scope)
    try:
        refs = await governance_transitions.resolve_evidence_refs(
            db, exc, [r.model_dump(mode="json") for r in body.evidence_refs]
        )
        governance_transitions.submit_remediation(
            db, exc, body.evidence, user.id, evidence_refs=refs
        )
    except governance_transitions.LifecycleError as err:
        raise _lifecycle_http(err) from err
    await db.commit()
    await db.refresh(exc)
    cards = await _card_brief_map(db, {exc.card_id, exc.initiative_id, exc.product_id}, read_scope)
    return _exception_dict(exc, cards)


@router.post("/exceptions/{exception_id}/remediation/verify")
async def verify_remediation(
    exception_id: uuid.UUID,
    body: RemediationVerify,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Independently verify submitted remediation, or return it (D-40).

    ``verified`` also needs the standards check to show the card no longer
    uses the standard, or — where the pair cannot be checked — cited card
    evidence unchanged since submission, at least one file among it, and the
    verifier's explicit attestation (I-32, I-36)."""
    await PermissionService.require_permission(db, user, "tech_standards.approve_exception")
    read_scope = await CardReadScope.load(db, user)
    exc = await _get_exception(db, exception_id, read_scope)
    verifying = body.outcome == "verified"
    usage = (
        await standard_usage_persists(db, exc.standard_id, exc.card_id, exc) if verifying else None
    )
    evidence = (
        await governance_transitions.check_evidence(db, exc)
        if verifying and usage is None
        else None
    )
    try:
        governance_transitions.verify_remediation(
            db,
            exc,
            body.outcome,
            body.note,
            user.id,
            usage_persists=usage,
            evidence=evidence,
            attestation=body.attestation.model_dump() if body.attestation else None,
        )
    except governance_transitions.LifecycleError as err:
        raise _lifecycle_http(err) from err
    await db.commit()
    await db.refresh(exc)
    cards = await _card_brief_map(db, {exc.card_id, exc.initiative_id, exc.product_id}, read_scope)
    return _exception_dict(exc, cards)


@router.post("/exceptions/{exception_id}/withdraw")
async def withdraw_exception(
    exception_id: uuid.UUID,
    body: ExceptionWithdraw,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Withdraw a non-terminal exception with a reason (D-40, I-30).

    Pending, approved (past its expiry too) or awaiting verification. The
    original requester or a holder of ``tech_standards.manage``."""
    await PermissionService.require_permission(db, user, "tech_standards.view")
    read_scope = await CardReadScope.load(db, user)
    exc = await _get_exception(db, exception_id, read_scope)
    is_manager = await PermissionService.check_permission(db, user, "tech_standards.manage")
    if not governance_transitions.may_withdraw(exc, user.id, is_manager=is_manager):
        raise HTTPException(
            status_code=403,
            detail={"code": "not_requester", "message": "Only the requester or a manager"},
        )
    try:
        governance_transitions.withdraw_exception(db, exc, body.reason, user.id)
    except governance_transitions.LifecycleError as err:
        raise _lifecycle_http(err) from err
    await db.commit()
    await db.refresh(exc)
    cards = await _card_brief_map(db, {exc.card_id, exc.initiative_id, exc.product_id}, read_scope)
    return _exception_dict(exc, cards)


@router.delete("/exceptions/{exception_id}", status_code=204)
async def delete_exception(
    exception_id: uuid.UUID,
    reason: str | None = Query(None, max_length=2000),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Permanently delete an exception recorded in error (D-40, I-27).

    An administrative correction: it needs ``tech_standards.delete_exception``
    (no default role holds it) and a reason, writes an admin audit record, and
    appends a final ``deleted`` row to the exception's history; earlier rows
    are kept unchanged and the reason lives in the audit record (I-33).
    Routine closing is a withdrawal, not a delete."""
    await PermissionService.require_permission(db, user, "tech_standards.delete_exception")
    exc = await _get_exception(db, exception_id, await CardReadScope.load(db, user))
    try:
        _, reason = governance_transitions.record_deletion(db, exc, reason, user.id)
    except governance_transitions.LifecycleError as err:
        raise _lifecycle_http(err) from err
    standard = await db.get(TechStandard, exc.standard_id)
    card_name = (
        await db.scalar(select(Card.name).where(Card.id == exc.card_id)) if exc.card_id else None
    )
    await audit_log.record(
        db,
        action="admin.tech_standard_exception.deleted",
        category="admin",
        actor=user,
        target=("tech_standard_exception", str(exc.id), standard.name if standard else None),
        context={
            "standard": standard.name if standard else None,
            "card": card_name,
            "status": exc.status,
            "deletion_reason": reason,
        },
    )
    await risk_governance.remove_record_links(db, "exception", exc.id, user.id)
    await db.delete(exc)
    await db.commit()
