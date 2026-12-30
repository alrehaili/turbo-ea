"""NEA evidence-pack aggregation + workbook builder ([FORK] — noraPlan.md WP5.3).

Reads the live landscape and NORA overlays and renders a multi-sheet ``.xlsx``:
Overview, EA Maturity, Program Status, BRM Coverage, Shared Services,
Standards Compliance, and Approval History. Each sheet builder degrades
gracefully if its source table is empty or a field is missing, so a pack can
be produced at any maturity of the deployment.
"""

from __future__ import annotations

import logging
from datetime import date, datetime, timezone
from io import BytesIO

from openpyxl import Workbook
from openpyxl.styles import Font
from openpyxl.worksheet.worksheet import Worksheet
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.card_type import CardType
from app.models.event import Event
from app.models.maturity import MaturityAssessment, MaturityDimensionScore
from app.models.nora_program import EaProgramDeliverable
from app.models.reference_model import ReferenceModelMapping
from app.models.tech_standard import WAIVER_ACTIVE_STATUSES, StandardException, TechStandard
from app.models.user import User
from app.services.maturity import compute_overall_score
from app.services.nora_program import get_active_methodology, split_deliverables
from app.services.reference_models import items_for, resolve_active_model

log = logging.getLogger(__name__)

_HEADER_FONT = Font(bold=True)
_TITLE_FONT = Font(bold=True, size=14)

# Approval-related event types surfaced in the audit sheet. The names are the ones
# the routes publish: one per approval action, and the two ways a card goes live.
_APPROVAL_EVENT_TYPES = (
    "card.approval_status.submit",
    "card.approval_status.approve",
    "card.approval_status.reject",
    "card.approval_status.reset",
    "card.promotion_submitted",
    "card.promotion_completed",
    "card.state_promoted",
    "nora_program.deliverable_updated",
    "maturity.assessment_updated",
)
#: The sheet shows this many events, the latest first, and says so when it is cut.
_MAX_AUDIT_EVENTS = 500


NOT_AVAILABLE = "Not available"
NO_BUSINESS_MODEL = (
    "No business reference model is published and this metamodel has no BRM code on a "
    "capability, so coverage cannot be measured."
)


def _truthy(v: object) -> bool:
    return v is True or (isinstance(v, str) and v.lower() in ("true", "yes", "1"))


def _write_header(ws: Worksheet, headers: list[str]) -> None:
    ws.append(headers)
    for cell in ws[ws.max_row]:
        cell.font = _HEADER_FONT


def _autosize(ws: Worksheet) -> None:
    for col in ws.columns:
        width = max((len(str(c.value)) for c in col if c.value is not None), default=10)
        ws.column_dimensions[col[0].column_letter].width = min(60, max(12, width + 2))


def _neutralise_formulas(wb: Workbook) -> None:
    """Store every cell that openpyxl read as a formula as plain text.

    openpyxl turns any string starting with ``=`` into a formula cell, and the
    sheets carry text people typed — card names, attributes, deliverable and
    standard titles, display names. This workbook authors no formulas of its
    own, so every formula cell is such a string: keep the characters, drop the
    formula type, and the spreadsheet application shows it instead of running it.
    """
    for ws in wb.worksheets:
        for row in ws.iter_rows():
            for cell in row:
                if cell.data_type == "f":
                    cell.data_type = "s"


async def _gather(db: AsyncSession) -> dict:
    """Collect every dataset once. Sub-queries are individually guarded so a
    single failure never aborts the whole pack."""

    async def _safe(name: str, coro):
        try:
            return await coro
        except Exception as e:  # noqa: BLE001
            log.warning("nea evidence subsection %s failed: %s", name, e)
            try:
                await db.rollback()
            except Exception:
                pass
            return None

    data: dict = {}

    # --- User display names (for audit + generated-by) --------------------
    async def _users():
        rows = await db.execute(select(User.id, User.display_name))
        return {uid: name for uid, name in rows.all()}

    data["users"] = await _safe("users", _users()) or {}

    # --- Cards (non-archived) for BRM + shared services + landscape -------
    async def _cards():
        rows = await db.execute(
            select(
                Card.id,
                Card.type,
                Card.name,
                Card.attributes,
                Card.architecture_state,
                Card.approval_status,
            ).where(Card.status != "ARCHIVED")
        )
        return list(rows.all())

    data["cards"] = await _safe("cards", _cards()) or []

    # Hidden card types are still counted (the pack's population is unchanged);
    # they are only named, so the totals can be reconciled with the NORA
    # dashboard, which leaves hidden types out (assessment F08).
    async def _hidden_types():
        rows = await db.execute(select(CardType.key).where(CardType.is_hidden.is_(True)))
        return {key for (key,) in rows.all()}

    data["hidden_types"] = await _safe("hidden_types", _hidden_types()) or set()

    # Which fields the capability, service and application types have on this
    # metamodel: a sheet says "not available" for a fact nobody can record.
    async def _fields():
        rows = await db.execute(
            select(CardType.key, CardType.fields_schema).where(
                CardType.key.in_(("BusinessCapability", "GovService", "Application"))
            )
        )
        return {
            key: {
                f["key"]: f.get("label") or f["key"]
                for section in schema or []
                for f in section.get("fields") or []
            }
            for key, schema in rows.all()
        }

    data["fields"] = await _safe("fields", _fields()) or {}

    # The published business reference model with the mappings the reference-model
    # pages keep; a rejected mapping is not one.
    async def _business_model():
        model = await resolve_active_model(db, "business")
        if model is None:
            return None
        items = {i.id: i for i in await items_for(db, model.id)}
        rows = await db.execute(
            select(ReferenceModelMapping.card_id, ReferenceModelMapping.item_id).where(
                ReferenceModelMapping.model_id == model.id,
                ReferenceModelMapping.mapping_status != "rejected",
            )
        )
        mappings: dict = {}
        for card_id, item_id in rows.all():
            if item_id in items:
                element = items[item_id]
                mappings.setdefault(card_id, []).append((element.code, element.name))
        return {
            "name": model.name,
            "version": model.version,
            "items": {i.code: i.name for i in items.values()},
            "mappings": {k: sorted(v) for k, v in mappings.items()},
        }

    data["business_model"] = await _safe("business_model", _business_model())

    # --- Program deliverables --------------------------------------------
    async def _deliverables():
        rows = await db.execute(
            select(EaProgramDeliverable).order_by(
                EaProgramDeliverable.stage_no, EaProgramDeliverable.sort_order
            )
        )
        methodology = await get_active_methodology(db)
        return split_deliverables(list(rows.scalars().all()), methodology)

    data["deliverables"], data["practice"] = await _safe("deliverables", _deliverables()) or (
        [],
        [],
    )

    # --- Latest maturity assessment + scores -----------------------------
    async def _maturity():
        latest = (
            await db.execute(
                select(MaturityAssessment)
                .order_by(MaturityAssessment.assessment_date.desc())
                .limit(1)
            )
        ).scalar_one_or_none()
        if latest is None:
            return None
        scores = list(
            (
                await db.execute(
                    select(MaturityDimensionScore).where(
                        MaturityDimensionScore.assessment_id == latest.id
                    )
                )
            )
            .scalars()
            .all()
        )
        return {"assessment": latest, "scores": scores}

    data["maturity"] = await _safe("maturity", _maturity())

    # --- Standards + exceptions ------------------------------------------
    async def _standards():
        standards = list((await db.execute(select(TechStandard))).scalars().all())
        exc_rows = await db.execute(
            select(
                StandardException.standard_id,
                StandardException.status,
                StandardException.expiry_date,
            )
        )
        return {"standards": standards, "exceptions": list(exc_rows.all())}

    data["standards"] = await _safe("standards", _standards()) or {
        "standards": [],
        "exceptions": [],
    }

    # --- Approval / governance audit events ------------------------------
    async def _events():
        rows = await db.execute(
            select(Event.event_type, Event.data, Event.user_id, Event.created_at, Card.name)
            .outerjoin(Card, Card.id == Event.card_id)
            .where(Event.event_type.in_(_APPROVAL_EVENT_TYPES))
            .order_by(Event.created_at.desc())
            .limit(_MAX_AUDIT_EVENTS + 1)
        )
        return list(rows.all())

    data["events"] = await _safe("events", _events()) or []

    return data


POPULATION_NOTE = (
    "Every non-archived card, hidden card types included. The NORA dashboard "
    "counts visible card types only, so its totals are lower by the hidden-type "
    "count below."
)


def _shown(value: object) -> object:
    """A figure nobody can record is "not available", never an empty cell or 0."""
    return NOT_AVAILABLE if value is None else value


def _sheet_overview(wb: Workbook, data: dict, summary: dict) -> None:
    ws = wb.active
    ws.title = "Overview"
    ws["A1"] = "NEA Alignment Evidence Pack"
    ws["A1"].font = _TITLE_FONT
    ws.append([])
    ws.append(["Generated at (UTC)", datetime.now(timezone.utc).isoformat(timespec="seconds")])
    ws.append([])
    _write_header(ws, ["Metric", "Value"])
    ws.append(["EA maturity — overall score (%)", _shown(summary.get("maturity_score"))])
    ws.append(["EA program progress (%)", summary.get("program_progress")])
    ws.append(["BRM coverage (%)", _shown(summary.get("brm_coverage"))])
    ws.append(["Business capabilities", summary.get("capabilities")])
    ws.append(["Shared-service candidates", _shown(summary.get("shared_services"))])
    ws.append(["Technology standards", summary.get("standards")])
    ws.append(["Open standard exceptions", summary.get("open_exceptions")])
    ws.append(["Cards — current state", summary.get("state_current")])
    ws.append(["Cards — transition state", summary.get("state_transition")])
    ws.append(["Cards — target state", summary.get("state_target")])
    ws.append(["Approved cards", summary.get("approved_cards")])
    ws.append([])
    ws.append(["Card population", POPULATION_NOTE])
    ws.append(["Cards counted (non-archived)", summary.get("cards_total")])
    ws.append(["  of which in hidden card types", summary.get("cards_hidden_types")])
    ws.append(["  of which in visible card types", summary.get("cards_visible_types")])
    _autosize(ws)


def _sheet_maturity(wb: Workbook, data: dict) -> None:
    ws = wb.create_sheet("EA Maturity")
    m = data.get("maturity")
    if not m:
        ws["A1"] = "No maturity assessment recorded."
        return
    a = m["assessment"]
    ws.append(["Assessment", a.title])
    ws.append(["Date", a.assessment_date.isoformat() if a.assessment_date else ""])
    ws.append(["Status", a.status])
    ws.append(["Overall score (%)", a.overall_score if a.overall_score is not None else ""])
    ws.append([])
    _write_header(ws, ["Dimension", "Current level", "Target level", "Gap"])
    for s in sorted(m["scores"], key=lambda s: (s.sort_order, s.dimension_name)):
        gap = max(0, (s.target_level or 0) - (s.level or 0))
        ws.append([s.dimension_name, s.level, s.target_level, gap])
    _autosize(ws)


def _sheet_program(wb: Workbook, data: dict) -> None:
    """The deliverables of the active methodology, then the practice checklist,
    which the progress figure leaves out as the program page does."""
    ws = wb.create_sheet("Program Status")
    _write_header(ws, ["Stage", "Deliverable", "Status"])
    for d in sorted(data.get("deliverables", []), key=lambda d: d.stage_no):
        ws.append([d.stage_no, d.title, d.status])
    for d in data.get("practice", []):
        ws.append(["Practice checklist", d.title, d.status])
    _autosize(ws)


def _sheet_brm(wb: Workbook, data: dict) -> tuple[int, float | None]:
    """The capabilities and the business reference model element of each.

    An element comes from the published model: an explicit mapping, or the code on
    the card. A metamodel without the code field and without a published model has
    no source, and the coverage is then ``None``, never 0.
    """
    ws = wb.create_sheet("BRM Coverage")
    caps = [c for c in data.get("cards", []) if c.type == "BusinessCapability"]
    fields = data.get("fields", {}).get("BusinessCapability", set())
    has_code, has_level = "brmCode" in fields, "brmLevel" in fields
    model = data.get("business_model")
    if not has_code and model is None:
        ws.append([NO_BUSINESS_MODEL])
        ws.append([])
        ws.append(["Coverage", NOT_AVAILABLE])
        ws.append(["Business capabilities", len(caps)])
        _autosize(ws)
        return len(caps), None
    names = model["items"] if model else {}
    explicit = model["mappings"] if model else {}
    header = ["Capability", "BRM code", "Reference element", "Mapping source"]
    _write_header(ws, header + (["BRM level"] if has_level else []))
    mapped = 0
    for c in caps:
        attrs = c.attributes or {}
        code = str(attrs.get("brmCode") or "").strip() if has_code else ""
        held = [e for e in explicit.get(c.id, []) if e[0] != code]
        # With a published model, a code it does not hold maps to nothing.
        known = bool(code) and (model is None or code in names)
        if known or held:
            mapped += 1
        codes = [x for x in (code, *(k for k, _ in held)) if x]
        elements = [x for x in (names.get(code, ""), *(n for _, n in held)) if x]
        source = [
            *(["Code on the card"] if known else []),
            *(["Code not in the published model"] if code and not known else []),
            *(["Reference model mapping"] if held else []),
        ]
        row = [c.name, ", ".join(codes), ", ".join(elements), " + ".join(source) or "Not mapped"]
        ws.append(row + ([attrs.get("brmLevel") or ""] if has_level else []))
    coverage = round(100 * mapped / len(caps), 1) if caps else 0.0
    ws.append([])
    ws.append(["Published model", f"{model['name']} {model['version']}" if model else "None"])
    ws.append(["Coverage (%)", coverage])
    ws.append(["Mapped / total", f"{mapped} / {len(caps)}"])
    _autosize(ws)
    return len(caps), coverage


#: Where each metamodel records that a card is shared: (type, field, value). A
#: value of ``None`` means a yes/no field.
_SHARED_FACTS = (
    ("Application", "sharedService", None),
    ("GovService", "sharedServiceConsumer", None),
    ("Application", "ownershipScope", "shared"),
)


def _sheet_shared_services(wb: Workbook, data: dict) -> int | None:
    ws = wb.create_sheet("Shared Services")
    fields = data.get("fields", {})
    facts = [f for f in _SHARED_FACTS if f[1] in fields.get(f[0], {})]
    if not facts:
        ws.append(["This metamodel records no shared-service fact."])
        ws.append(["Shared-service candidates", NOT_AVAILABLE])
        _autosize(ws)
        return None
    _write_header(ws, ["Card", "Type", "Shared flag", "Recorded in"])
    shared: list = []
    for c in data.get("cards", []):
        for type_key, key, wanted in facts:
            value = (c.attributes or {}).get(key)
            if c.type == type_key and (value == wanted if wanted else _truthy(value)):
                shared.append(c.id)
                ws.append([c.name, c.type, "Yes", fields[type_key][key]])
                break
    if not shared:
        ws.append(["No shared-service candidates flagged.", "", "", ""])
    unrecorded = sorted({"Application", "GovService"} - {f[0] for f in facts})
    if unrecorded:
        ws.append([])
        ws.append([f"Not recorded in this metamodel for: {', '.join(unrecorded)}"])
    _autosize(ws)
    return len(shared)


def _sheet_standards(wb: Workbook, data: dict) -> tuple[int, int]:
    ws = wb.create_sheet("Standards Compliance")
    std = data.get("standards", {})
    standards = std.get("standards", [])
    exceptions = std.get("exceptions", [])
    today = date.today()
    open_exc_by_std: dict = {}
    open_total = 0
    for standard_id, status, expiry in exceptions:
        active = status in WAIVER_ACTIVE_STATUSES and (expiry is None or expiry >= today)
        if status == "requested" or active:
            open_exc_by_std[standard_id] = open_exc_by_std.get(standard_id, 0) + 1
            open_total += 1
    _write_header(ws, ["Standard", "Status", "Mandate", "Issuing body", "Open exceptions"])
    for s in standards:
        ws.append(
            [s.name, s.status, s.mandate, s.standard_body or "", open_exc_by_std.get(s.id, 0)]
        )
    if not standards:
        ws.append(["No technology standards recorded.", "", "", "", ""])
    _autosize(ws)
    return len(standards), open_total


def _sheet_audit(wb: Workbook, data: dict) -> None:
    ws = wb.create_sheet("Approval History")
    _write_header(ws, ["Timestamp (UTC)", "Event", "User", "Detail", "Card"])
    users = data.get("users", {})
    events = data.get("events", [])
    for event_type, payload, user_id, created_at, card_name in events[:_MAX_AUDIT_EVENTS]:
        detail = ""
        if isinstance(payload, dict):
            detail = (
                payload.get("status")
                or payload.get("action")
                or payload.get("approval_status")
                or payload.get("to")
                or ""
            )
        ws.append(
            [
                created_at.isoformat(timespec="seconds") if created_at else "",
                event_type,
                users.get(user_id, ""),
                detail,
                card_name or "",
            ]
        )
    if len(events) > _MAX_AUDIT_EVENTS:
        ws.append([])
        ws.append([f"Only the latest {_MAX_AUDIT_EVENTS} events are listed."])
    _autosize(ws)


async def build_evidence_pack(db: AsyncSession) -> tuple[bytes, dict]:
    """Build the workbook, returning ``(xlsx_bytes, summary)``."""
    data = await _gather(db)

    # Landscape/approval roll-ups for the Overview + summary.
    cards = data.get("cards", [])
    state_counts = {"current": 0, "transition": 0, "target": 0}
    approved = 0
    hidden_types = data.get("hidden_types") or set()
    hidden_cards = sum(1 for c in cards if c.type in hidden_types)
    for c in cards:
        st = c.architecture_state or "current"
        state_counts[st] = state_counts.get(st, 0) + 1
        if c.approval_status == "APPROVED":
            approved += 1

    deliverables = data.get("deliverables", [])
    in_scope = [d for d in deliverables if d.status != "descoped"]
    program_progress = (
        round(100 * len([d for d in in_scope if d.status == "approved"]) / len(in_scope))
        if in_scope
        else 0
    )

    maturity_score = None
    if data.get("maturity"):
        a = data["maturity"]["assessment"]
        maturity_score = (
            a.overall_score
            if a.overall_score is not None
            else compute_overall_score(data["maturity"]["scores"])
        )

    wb = Workbook()
    _sheet_maturity(wb, data)  # created after active; overview fills active below
    caps, brm_coverage = _sheet_brm(wb, data)
    shared = _sheet_shared_services(wb, data)
    n_standards, open_exc = _sheet_standards(wb, data)
    _sheet_program(wb, data)
    _sheet_audit(wb, data)

    summary = {
        "maturity_score": maturity_score,
        "program_progress": program_progress,
        "brm_coverage": brm_coverage,
        "capabilities": caps,
        "shared_services": shared,
        "standards": n_standards,
        "open_exceptions": open_exc,
        "state_current": state_counts.get("current", 0),
        "state_transition": state_counts.get("transition", 0),
        "state_target": state_counts.get("target", 0),
        "approved_cards": approved,
        "cards_total": len(cards),
        "cards_hidden_types": hidden_cards,
        "cards_visible_types": len(cards) - hidden_cards,
    }
    # Overview reuses the default active sheet, so it is already first.
    _sheet_overview(wb, data, summary)

    _neutralise_formulas(wb)
    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue(), summary
