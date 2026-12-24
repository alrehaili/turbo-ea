"""The technology standards check on a GovOrg workspace (WP3.3, FC05-11).

Reads the actual uses of Technology Products (an application developed with or
using a product, a server running one, an appliance based on one), judges each
through ``standard_rules`` and returns them all: what was not assessed is
listed, not left out. Three results stay apart (GD-09): the vendor's support
dates, the GovOrg classification of the standard, and this compliance result.

Only what is in use counts: active cards in the current state, and
relationships in effect today. A deployment whose asset or product the reader
may not see is not there at all.

[FORK]
"""

from __future__ import annotations

import uuid
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, replace
from datetime import date
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.relation import Relation
from app.models.relation_type import RelationType
from app.models.tech_standard import (
    WAIVER_ACTIVE_STATUSES,
    StandardApplicability,
    StandardException,
    TechStandard,
)
from app.services import semantics
from app.services import standard_rules as rules
from app.services.card_read_scope import CardReadScope
from app.services.lifecycle import lifecycle_in_effect_sql

CATEGORY_FIELD = "productCategory"
VERSION_FIELD = "productVersionModel"
ROLE_ATTRIBUTE = "technologyUsageRole"
ENVIRONMENT_FIELD = "environment"
_NO_ENVIRONMENT = "notSpecified"
_APPLICATION = "Application"


@dataclass(frozen=True)
class CardRef:
    id: uuid.UUID
    name: str
    type: str
    attributes: dict[str, Any]

    def brief(self) -> dict[str, str]:
        return {"id": str(self.id), "name": self.name, "type": self.type}


@dataclass(frozen=True)
class Found:
    """One deployment with its cards, its verdict and the standard behind it."""

    use: rules.Deployment
    asset: CardRef
    product: CardRef
    verdict: rules.Verdict
    standard: TechStandard | None


def _values(value: Any) -> frozenset[str]:
    found = value if isinstance(value, list) else [value]
    return frozenset(str(v) for v in found if v and v != _NO_ENVIRONMENT)


def _text(value: Any) -> str | None:
    return str(value).strip() or None if value is not None else None


async def asset_types(db: AsyncSession) -> set[str]:
    """The card types that can use a product, from the relationships themselves."""
    rows = await db.execute(
        select(RelationType.source_type_key).where(
            RelationType.key.in_(semantics.link_keys("deployment_product"))
        )
    )
    return set(rows.scalars().all())


async def _cards(
    db: AsyncSession, ids: Iterable[uuid.UUID], scope: CardReadScope
) -> dict[uuid.UUID, CardRef]:
    wanted = set(ids)
    if not wanted:
        return {}
    rows = await db.execute(
        select(Card.id, Card.name, Card.type, Card.attributes).where(
            Card.id.in_(wanted),
            Card.status == "ACTIVE",
            Card.architecture_state == "current",
            lifecycle_in_effect_sql(Card),
            *scope.where(Card, mode="module"),
        )
    )
    return {cid: CardRef(cid, name, kind, attrs or {}) for cid, name, kind, attrs in rows.all()}


async def _relations(
    db: AsyncSession, role: semantics.LinkRole, asset_id: uuid.UUID | None = None
) -> list[Relation]:
    query = select(Relation).where(
        Relation.type.in_(semantics.link_keys(role)), lifecycle_in_effect_sql(Relation)
    )
    if asset_id is not None:
        query = query.where(Relation.source_id == asset_id)
    return list((await db.execute(query)).scalars().all())


async def deployments(
    db: AsyncSession, scope: CardReadScope, asset_id: uuid.UUID | None = None
) -> list[tuple[rules.Deployment, CardRef, CardRef]]:
    """Every actual use, once per asset, product, version and role."""
    used = semantics.linked(
        "deployment_product", await _relations(db, "deployment_product", asset_id)
    )
    hosted = semantics.linked(
        "application_host", await _relations(db, "application_host", asset_id)
    )
    cards = await _cards(db, [i for a, b, _ in (*used, *hosted) for i in (a, b)], scope)
    # Where an application runs is said by its hosting, or else by the host.
    runs_in: dict[uuid.UUID, set[str]] = {}
    for application, host, relation in hosted:
        if application not in cards or host not in cards:
            continue
        said = _values((relation.attributes or {}).get(ENVIRONMENT_FIELD))
        runs_in.setdefault(application, set()).update(
            said or _values(cards[host].attributes.get(ENVIRONMENT_FIELD))
        )
    out: dict[tuple[uuid.UUID, uuid.UUID, str | None, str | None], Any] = {}
    for asset_key, product_key, relation in used:
        asset, product = cards.get(asset_key), cards.get(product_key)
        if asset is None or product is None:
            continue
        use = rules.Deployment(
            asset_id=asset.id,
            product_id=product.id,
            category=_text(product.attributes.get(CATEGORY_FIELD)),
            version=_text(product.attributes.get(VERSION_FIELD)),
            role=_text((relation.attributes or {}).get(ROLE_ATTRIBUTE)),
            environments=(
                _values(asset.attributes.get(ENVIRONMENT_FIELD))
                or frozenset(runs_in.get(asset.id, set()))
            ),
        )
        out.setdefault((asset.id, product.id, use.version, use.role), (use, asset, product))
    return sorted(
        out.values(), key=lambda row: (row[1].name.lower(), row[2].name.lower(), row[0].role or "")
    )


def as_scope(row: StandardApplicability) -> rules.Scope:
    return rules.Scope(
        standard_id=row.standard_id,
        product_id=row.product_id,
        category=row.product_category,
        version_from=row.version_from,
        version_to=row.version_to,
        role=row.usage_role,
        environment=row.environment,
        valid_from=row.valid_from,
        valid_to=row.valid_to,
        excluded=row.excluded,
    )


async def load_scopes(db: AsyncSession, standard_id: uuid.UUID | None = None) -> list[rules.Scope]:
    query = select(StandardApplicability).order_by(StandardApplicability.id)
    if standard_id is not None:
        query = query.where(StandardApplicability.standard_id == standard_id)
    return [as_scope(row) for row in (await db.execute(query)).scalars().all()]


async def _waivers(db: AsyncSession, today: date) -> list[rules.Waiver]:
    """The exceptions in force. One without an end date covers nothing (GD-33)."""
    rows = await db.execute(
        select(StandardException).where(
            StandardException.status.in_(WAIVER_ACTIVE_STATUSES),
            StandardException.card_id.is_not(None),
        )
    )
    return [
        rules.Waiver(
            id=e.id,
            standard_id=e.standard_id,
            asset_id=e.card_id,
            product_id=e.product_id,
            version=e.product_version,
            role=e.usage_role,
            environment=e.environment,
            expires=e.expiry_date,
        )
        for e in rows.scalars().all()
        if e.card_id is not None and e.expiry_date is not None and e.expiry_date >= today
    ]


async def check(db: AsyncSession, scope: CardReadScope) -> list[Found]:
    """Every deployment the reader may see, with its result."""
    today = date.today()
    standards = {s.id: s for s in (await db.execute(select(TechStandard))).scalars().all()}
    scopes = await load_scopes(db)
    waivers = await _waivers(db, today)
    status = {sid: s.status for sid, s in standards.items()}
    found = []
    for use, asset, product in await deployments(db, scope):
        verdict = rules.judge(use, scopes, status, waivers, today)
        found.append(
            Found(
                use,
                asset,
                product,
                verdict,
                standards.get(verdict.standard_id) if verdict.standard_id else None,
            )
        )
    return found


def _row(found: Found) -> dict[str, Any]:
    use, verdict, standard = found.use, found.verdict, found.standard
    waiver = verdict.waiver
    return {
        "asset": found.asset.brief(),
        "product": found.product.brief(),
        "product_category": use.category,
        "product_version": use.version,
        "usage_role": use.role,
        "environments": sorted(use.environments),
        # The vendor's dates: a fact beside the result, never part of it (GD-09).
        "vendor_support_end": _text(found.product.attributes.get("supportEndDate")),
        "vendor_extended_support_end": _text(
            found.product.attributes.get("extendedSupportEndDate")
        ),
        "result": verdict.result,
        "reason": verdict.reason,
        "standard": (
            {"id": str(standard.id), "name": standard.name, "status": standard.status}
            if standard
            else None
        ),
        "exception_id": str(waiver.id) if waiver else None,
        "exception_expiry": waiver.expires.isoformat() if waiver and waiver.expires else None,
    }


def _violation(found: Found) -> dict[str, Any]:
    """A use without an exception, in the shape the drill-downs already read."""
    assert found.standard is not None
    version = f" {found.use.version}" if found.use.version else ""
    return {
        "card_id": str(found.asset.id),
        "card_name": found.asset.name,
        "card_type": found.asset.type,
        "standard_id": str(found.standard.id),
        "standard_name": found.standard.name,
        "standard_status": found.standard.status,
        "tech_category": None,
        "via": "application" if found.asset.type == _APPLICATION else "component",
        "component_name": f"{found.product.name}{version}",
        "waived": False,
        "exception_id": None,
        "exception_expiry": None,
    }


async def _unavailable(
    db: AsyncSession, scope: CardReadScope, found: Sequence[Found]
) -> str | None:
    """Why there is no figure, or ``None`` when there is one."""
    has_scope = await db.scalar(select(StandardApplicability.id).limit(1))
    if has_scope is None:
        return "no_standard_scope"
    types = {*await asset_types(db), semantics.type_key("technology_product")}
    if any(not scope.type_readable(t, mode="module") for t in types):
        return "deployment_type_hidden"
    if not found:
        return "no_deployment"
    if rules.figures(f.verdict.result for f in found).assessed == 0:
        return "no_assessed_deployment"
    return None


async def assess(
    db: AsyncSession, scope: CardReadScope, found: Sequence[Found] | None = None
) -> dict[str, Any]:
    """The compliance figure, or the reason there is none. Counts deployments."""
    rows = found if found is not None else await check(db, scope)
    reason = await _unavailable(db, scope, rows)
    if reason is not None:
        return {"status": "unavailable", "reason": {"code": reason}}
    figures = rules.figures(f.verdict.result for f in rows)
    return {
        "status": "ok",
        "assessed": figures.assessed,
        "compliant": figures.counts[rules.COMPLIANT],
        "violating": figures.counts[rules.NON_COMPLIANT],
        "exceptions": figures.counts[rules.APPROVED_EXCEPTION],
        "population": figures.eligible,
        "compliance_pct": figures.compliance_pct,
        "coverage_pct": figures.coverage_pct,
        "violations": [_violation(f) for f in rows if f.verdict.result == rules.NON_COMPLIANT],
    }


async def scan(db: AsyncSession, scope: CardReadScope) -> dict[str, Any]:
    """The whole check for the standards page: every use and its result."""
    found = await check(db, scope)
    assessment = await assess(db, scope, found)
    figures = rules.figures(f.verdict.result for f in found)
    violations = [_violation(f) for f in found if f.verdict.result == rules.NON_COMPLIANT]
    assessment.pop("violations", None)
    return {
        "summary": {
            "violations": len(violations),
            "waived": figures.counts[rules.APPROVED_EXCEPTION],
            "sunset_standards": 0,
            "prohibited_standards": 0,
        },
        "violations": violations,
        "assessment": assessment,
        "deployments": [_row(f) for f in found],
        "results": dict(figures.counts),
    }


def _within(use: rules.Deployment, environment: str | None) -> rules.Deployment | None:
    """The part of a use that runs in the environment; ``None`` when none does."""
    if environment is None or not use.environments:
        return use
    if environment not in use.environments:
        return None
    return replace(use, environments=frozenset({environment}))


async def usage_persists(db: AsyncSession, exception: StandardException) -> bool | None:
    """Whether the card still uses the technology the exception was for.

    ``True`` while a use inside the exception's scope breaks the standard,
    ``None`` when that cannot be told, ``False`` once there is none."""
    if exception.card_id is None:
        return None
    card = await db.get(Card, exception.card_id)
    if card is None or card.type not in await asset_types(db):
        return None
    if card.status != "ACTIVE":
        return False
    scopes = await load_scopes(db, exception.standard_id)
    standard = await db.get(TechStandard, exception.standard_id)
    if not scopes or standard is None:
        return None
    today = date.today()
    cover = rules.Waiver(
        id=exception.id,
        standard_id=exception.standard_id,
        asset_id=exception.card_id,
        product_id=exception.product_id,
        version=exception.product_version,
        role=exception.usage_role,
    )
    results = [
        rules.judge(within, scopes, {standard.id: standard.status}, (), today)
        for use, _, _ in await deployments(db, CardReadScope.everything(), exception.card_id)
        if cover.covers(use, None) and (within := _within(use, exception.environment)) is not None
    ]
    if any(r.result == rules.NON_COMPLIANT for r in results):
        return True
    if any(r.result == rules.NOT_ASSESSED and r.reason != "no_standard" for r in results):
        return None
    return False


# ── What a standard says about one product ───────────────────────────────


async def classification(db: AsyncSession, product: Card) -> dict[str, Any]:
    """The GovOrg classification of a product, read from the standards each time.

    ``status`` is one word when every scope of the closest kind agrees,
    ``varies`` when it depends on the use, ``not_assessed`` when none applies or
    the version does not tell."""
    attributes = product.attributes or {}
    today = date.today()
    rows = await db.execute(
        select(StandardApplicability, TechStandard)
        .join(TechStandard, TechStandard.id == StandardApplicability.standard_id)
        .where(
            (StandardApplicability.product_id == product.id)
            | (StandardApplicability.product_category == _text(attributes.get(CATEGORY_FIELD)))
        )
        .order_by(TechStandard.name, StandardApplicability.id)
    )
    version = _text(attributes.get(VERSION_FIELD))
    applying = [
        (row, standard)
        for row, standard in rows.all()
        if (row.valid_from is None or row.valid_from <= today)
        and (row.valid_to is None or row.valid_to >= today)
        and rules.version_in_range(version, row.version_from, row.version_to) is not False
    ]
    counting = [(r, s) for r, s in applying if not r.excluded]
    nearest = [(r, s) for r, s in counting if r.product_id is not None] or counting
    closest = {s.status for _, s in nearest}
    # A version that cannot be compared leaves open whether the standard applies.
    unknown = any(
        rules.version_in_range(version, r.version_from, r.version_to) is None for r, _ in nearest
    )
    if not closest or unknown:
        status = "not_assessed"
    else:
        status = closest.pop() if len(closest) == 1 else "varies"
    return {
        "status": status,
        "scopes": [
            {
                "standard": {"id": str(s.id), "name": s.name, "status": s.status},
                "by_category": r.product_id is None,
                "version_from": r.version_from,
                "version_to": r.version_to,
                "usage_role": r.usage_role,
                "environment": r.environment,
                "excluded": r.excluded,
            }
            for r, s in applying
        ],
    }
