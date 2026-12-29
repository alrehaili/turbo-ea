"""Compares a GovOrg workbook with the inventory and applies the difference.

``read`` turns the file into plain rows without a database. ``run`` works out
what each row changes and writes it through the shared services; the caller
decides whether the result stays (a preview is the same run, rolled back), so
what a preview reports is what the import does.
"""

from __future__ import annotations

import hashlib
import io
import json
import uuid
import zipfile
from collections import Counter
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field, replace
from datetime import date
from typing import Any

from fastapi import HTTPException
from openpyxl import load_workbook
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.user import User
from app.schemas.relation import RelationBulkOperation, RelationRefInput
from app.services import card_write_service, semantics, unit_ownership
from app.services.card_read_scope import CardReadScope
from app.services.card_resolver import decode_ref, unescape_whole
from app.services.govorg_workbook import layout as lay
from app.services.govorg_workbook.landscape import (
    CardReferenceError,
    CardRow,
    Index,
    Landscape,
    LinkRow,
)
from app.services.permission_service import PermissionService
from app.services.relation_rules import error_text

MAX_ROWS = 50_000
MAX_UNPACKED = 400 * 1024 * 1024
# What a preview lists in full; the counts always cover everything.
MAX_LISTED = 2_000


class NotAWorkbookError(ValueError):
    """The file cannot be read as a GovOrg workbook. ``code`` names the reason."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


# ---------------------------------------------------------------------------
# The file
# ---------------------------------------------------------------------------


@dataclass
class RawRow:
    sheet: str
    number: int
    cells: dict[str, Any]
    #: Which of several files imported together holds the row.
    file: str = ""

    @property
    def place(self) -> tuple[str, str, int]:
        return self.file, self.sheet, self.number


@dataclass
class RawSheet:
    title: str
    #: What the sheet holds: its first technical key, ``None`` when it has none.
    key: str | None
    columns: list[str]
    repeated: list[str]
    rows: list[RawRow]
    file: str = ""


@dataclass
class RawWorkbook:
    digest: str
    sheets: list[RawSheet]
    #: The collection assignment the file answers, as its guide sheet says.
    assignment: str | None = None


#: What a coordinator decides about a row that describes something recorded.
SAME, LEAVE_OUT = "same", "leave_out"


@dataclass(frozen=True)
class Collection:
    """The files of several departments imported as one (GD-51)."""

    #: File → its department, by unit and by name.
    units: Mapping[str, uuid.UUID]
    names: Mapping[str, str]
    #: ``RawRow.place`` → ``SAME`` or ``LEAVE_OUT``.
    decisions: Mapping[tuple[str, str, int], str] = field(default_factory=dict)


def combine(files: Mapping[str, RawWorkbook]) -> RawWorkbook:
    """Several workbooks as one, each row marked with its file. Raises
    :class:`NotAWorkbookError` when they are too large together."""
    sheets = [
        replace(sheet, file=file, rows=[replace(row, file=file) for row in sheet.rows])
        for file, book in files.items()
        for sheet in book.sheets
    ]
    if sum(len(s.rows) for s in sheets) > MAX_ROWS:
        raise NotAWorkbookError("too_large", f"The workbooks have more than {MAX_ROWS} rows")
    digests = json.dumps([[file, book.digest] for file, book in files.items()])
    return RawWorkbook(hashlib.sha256(digests.encode()).hexdigest(), sheets)


def read(data: bytes) -> RawWorkbook:
    """The filled cells of every sheet. Raises :class:`NotAWorkbookError`."""
    broken = NotAWorkbookError("unreadable", "The file is not a readable Excel workbook (.xlsx)")
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            if sum(entry.file_size for entry in archive.infolist()) > MAX_UNPACKED:
                raise NotAWorkbookError("too_large", "The workbook is too large")
        book = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    except NotAWorkbookError:
        raise
    except Exception as exc:  # noqa: BLE001 — openpyxl raises whatever the file breaks
        raise broken from exc
    try:
        sheets = [_read_sheet(ws) for ws in book.worksheets]
    except NotAWorkbookError:
        raise
    except Exception as exc:  # noqa: BLE001
        raise broken from exc
    finally:
        book.close()
    if sum(len(s.rows) for s in sheets) > MAX_ROWS:
        raise NotAWorkbookError("too_large", f"The workbook has more than {MAX_ROWS} rows")
    if not any(s.key == lay.RELATIONSHIPS or _type_of(s) for s in sheets):
        raise NotAWorkbookError(
            "not_govorg",
            "This is not a GovOrg workbook: the hidden first row with the column keys is missing",
        )
    # The guide holds its own key and, in a department's file, the assignment.
    guide = next((s.columns for s in sheets if s.key == lay.GUIDE), [])
    assignment = next((c for c in guide if lay.as_uuid(c)), None)
    return RawWorkbook(hashlib.sha256(data).hexdigest(), sheets, assignment)


def _type_of(sheet: RawSheet) -> str | None:
    if sheet.key and sheet.key.startswith(lay.CARD_SHEET):
        return sheet.key.removeprefix(lay.CARD_SHEET)
    return None


_KNOWN = (lay.RELATIONSHIPS, lay.NATIVE, *lay.HELP)


def _read_sheet(ws: Any) -> RawSheet:
    if hasattr(ws, "reset_dimensions"):
        ws.reset_dimensions()  # what the file claims about its size is often wrong
    rows = ws.iter_rows(values_only=True)
    keys = [str(v).strip() if v is not None else "" for v in next(rows, ())]
    # The columns may have been moved, so the sheet's own key is looked for.
    own = next((k for k in keys if k in _KNOWN or k.startswith(lay.CARD_SHEET)), None)
    sheet = RawSheet(ws.title, own, [k for k in keys if k], [], [])
    sheet.repeated = [k for k, n in Counter(sheet.columns).items() if n > 1]
    if own is None or own in lay.HELP:
        return sheet
    for number, values in enumerate(rows, start=lay.HEADING_ROW):
        if number < lay.FIRST_ROW:
            continue
        cells = {
            key: cell
            for key, value in zip(keys, values)
            if key and (cell := lay.normalized(value)) is not None
        }
        if cells:
            sheet.rows.append(RawRow(ws.title, number, cells))
            if len(sheet.rows) > MAX_ROWS:
                raise NotAWorkbookError("too_large", f"The workbook has more than {MAX_ROWS} rows")
    return sheet


# ---------------------------------------------------------------------------
# The result
# ---------------------------------------------------------------------------


@dataclass
class Issue:
    level: str  # "error" | "warning"
    code: str
    sheet: str
    row: int | None = None
    column: lay.Labels | None = None
    params: dict[str, Any] = field(default_factory=dict)
    #: Set when the refusal comes from a shared service: its own English text.
    message: str | None = None
    file: str = ""


@dataclass
class FieldChange:
    column: lay.Labels
    old: Any
    new: Any


@dataclass
class RowChange:
    sheet: str
    row: int
    kind: str  # "card" | "relationship"
    action: str  # "create" | "update"
    name: str
    fields: list[FieldChange] = field(default_factory=list)
    file: str = ""


@dataclass
class Result:
    changes: list[RowChange] = field(default_factory=list)
    issues: list[Issue] = field(default_factory=list)
    unchanged: Counter[str] = field(default_factory=Counter)
    sheets: list[str] = field(default_factory=list)
    #: Nudges for the people who follow a changed card, sent after the commit.
    notifications: list[dict] = field(default_factory=list)

    @property
    def has_errors(self) -> bool:
        return any(i.level == "error" for i in self.issues)

    def digest(self, file_digest: str) -> str:
        """What a preview promised: the same file, the same changes."""
        body = [
            [
                *(c.sheet, c.row, c.kind, c.action, c.name),
                [[f.column, f.old, f.new] for f in c.fields],
                *([c.file] if c.file else []),
            ]
            for c in self.changes
        ]
        text = json.dumps([file_digest, body], default=str, sort_keys=True)
        return hashlib.sha256(text.encode()).hexdigest()


# ---------------------------------------------------------------------------
# Comparing and applying
# ---------------------------------------------------------------------------


@dataclass
class _CardPlan:
    raw: RawRow
    type: str
    card: CardRow | None  # None: a new card
    values: dict[str, Any] = field(default_factory=dict)
    refs: dict[str, str | None] = field(default_factory=dict)  # parent / successor as typed
    change: RowChange | None = None
    id: uuid.UUID | None = None

    @property
    def name(self) -> str:
        return self.values.get("name") or (self.card.name if self.card else "")


async def run(
    db: AsyncSession,
    user: User,
    workbook: RawWorkbook,
    *,
    lang: str,
    dry_run: bool,
    collection: Collection | None = None,
) -> Result:
    """Work out and write every change. Never commits: the caller keeps the
    result only when it has no error. ``collection`` belongs to a workbook made
    by :func:`combine`."""
    scope = await CardReadScope.load(db, user)
    landscape = await Landscape.load(db, scope)
    return await _Run(db, user, scope, landscape, lang, dry_run, collection).go(workbook)


class _Run:
    def __init__(
        self,
        db: AsyncSession,
        user: User,
        scope: CardReadScope,
        landscape: Landscape,
        lang: str,
        dry_run: bool,
        collection: Collection | None,
    ) -> None:
        self.collection = collection
        self.db = db
        self.user = user
        self.scope = scope
        self.actor = card_write_service.WriteActor.from_user(user)
        self.land = landscape
        self.lang = lang
        self.dry_run = dry_run
        self.result = Result()
        self.before = Index(landscape.cards)
        #: The cards as they stand after the writes made so far.
        self.now: dict[uuid.UUID, CardRow] = dict(landscape.cards)
        # The cards of each name, to see a duplicate before it is made.
        self._named: dict[tuple[str, str], list[CardRow]] = {}
        for card in landscape.cards.values():
            self._remember(card)
        self._costs: dict[uuid.UUID | str, bool] = {}
        self._failed: set[tuple[str, str, int]] = set()
        # The rows that would add a card, by the name others refer to it with.
        self._new_rows: dict[tuple[str, str], RawRow] = {}
        # What this run added: card → its row, and the relationships.
        self._made: dict[uuid.UUID, RawRow] = {}
        self._made_links: list[tuple[str, uuid.UUID, uuid.UUID]] = []
        # Rows a coordinator decided describe a card that is already there.
        self._fills: list[tuple[_CardPlan, uuid.UUID]] = []

    def _remember(self, card: CardRow) -> None:
        key = (card.type, card.name.strip().casefold())
        self._named.setdefault(key, []).append(card)

    # -- reporting ---------------------------------------------------------

    def error(
        self,
        row: RawRow,
        code: str,
        column: lay.Column | None = None,
        *,
        message: str | None = None,
        **params: Any,
    ) -> None:
        self._failed.add(row.place)
        self.result.issues.append(
            Issue(
                "error",
                code,
                row.sheet,
                row.number,
                column.label if column else None,
                params,
                message,
                row.file,
            )
        )

    def refused(self, row: RawRow, exc: HTTPException) -> None:
        detail: dict[str, Any] = exc.detail if isinstance(exc.detail, dict) else {}
        params = detail.get("params")
        self.error(
            row,
            str(detail.get("code") or "refused"),
            message=error_text(exc),
            **(params if isinstance(params, dict) else {}),
        )

    def warn(self, row: RawRow, code: str, column: lay.Column | None = None, **params: Any) -> None:
        self.result.issues.append(
            Issue(
                "warning",
                code,
                row.sheet,
                row.number,
                column.label if column else None,
                params,
                file=row.file,
            )
        )

    def _decision(self, row: RawRow) -> str | None:
        return self.collection.decisions.get(row.place) if self.collection else None

    def _place_of(self, other: RawRow, row: RawRow) -> str:
        """The sheet of another row, with its department when that differs."""
        if self.collection is None or other.file == row.file:
            return other.sheet
        return f"{other.sheet} ({self.collection.names[other.file]})"

    # -- the whole workbook ------------------------------------------------

    async def go(self, workbook: RawWorkbook) -> Result:
        plans: list[_CardPlan] = []
        links: list[RawRow] = []
        seen: set[tuple[str, str]] = set()
        for sheet in workbook.sheets:
            if sheet.key in lay.HELP:
                continue
            type_key = _type_of(sheet)
            if sheet.key is None:
                self.result.issues.append(
                    Issue("warning", "sheet_ignored", sheet.title, file=sheet.file)
                )
                continue
            if type_key is not None and type_key not in self.land.layout.types:
                self.result.issues.append(
                    Issue("error", "type_unavailable", sheet.title, file=sheet.file)
                )
                continue
            if (sheet.file, sheet.key) in seen or sheet.repeated:
                again = (sheet.file, sheet.key) in seen
                code = "sheet_repeated" if again else "column_repeated"
                keys = ", ".join(sheet.repeated)
                self.result.issues.append(
                    Issue("error", code, sheet.title, params={"key": keys}, file=sheet.file)
                )
                continue
            seen.add((sheet.file, sheet.key))
            if sheet.key == lay.NATIVE:
                for row in sheet.rows:
                    if lay.NATIVE not in row.cells:
                        self.error(row, "native_row_added")
                continue
            columns = (
                self.land.layout.cards[type_key]
                if type_key is not None
                else lay.relationship_columns(self.land.layout.relationship_types.values())
            )
            unknown = [k for k in sheet.columns if k not in {c.key for c in columns}]
            if unknown:
                retired = lay.RETIRED_COLUMNS.issuperset(unknown)
                code = "column_retired" if retired else "column_unknown"
                self.result.issues.append(
                    Issue(
                        "error",
                        code,
                        sheet.title,
                        params={"key": ", ".join(unknown)},
                        file=sheet.file,
                    )
                )
                continue
            self.result.sheets.append(sheet.title)
            if type_key is None:
                links.extend(sheet.rows)
                continue
            for row in sheet.rows:
                if sheet.key not in row.cells and "name" in row.cells:
                    name = str(row.cells["name"]).strip().casefold()
                    self._new_rows.setdefault((type_key, name), row)
                if plan := await self._read_card(row, type_key, columns):
                    plans.append(plan)
        self._refuse_repeated_cards(plans)
        await self._create(plans)
        await self._update(plans)
        await self._set_new_successors(plans)
        # After the successors: a card another file adds may have got one.
        await self._fill()
        await self._links(links)
        await self._warn_unowned()
        order = {title: n for n, title in enumerate(self.result.sheets)}
        files = {file: n for n, file in enumerate(self.collection.units if self.collection else ())}
        self.result.changes.sort(key=lambda c: (files.get(c.file, 0), order.get(c.sheet, 0), c.row))
        self.result.issues.sort(
            key=lambda i: (i.level, files.get(i.file, 0), order.get(i.sheet, -1), i.row or 0)
        )
        return self.result

    # -- reading one card row ----------------------------------------------

    async def _read_card(
        self, row: RawRow, type_key: str, columns: list[lay.Column]
    ) -> _CardPlan | None:
        card: CardRow | None = None
        id_cell = row.cells.get(lay.CARD_SHEET + type_key)
        if id_cell is not None:
            card = self.now.get(lay.as_uuid(id_cell) or uuid.UUID(int=0))
            if card is None or card.type != type_key:
                self.error(row, "card_not_found", columns[0], value=str(id_cell))
                return None
        plan = _CardPlan(row, type_key, card)
        fields: list[FieldChange] = []
        for column in columns:
            if column.key not in row.cells or column.key.startswith(lay.CARD_SHEET):
                continue
            raw = row.cells[column.key]
            if column.key == "version" or raw in lay.UNCHANGED:
                continue
            if column.cost and not await self._sees_costs(card.id if card else None, type_key):
                # Before any comparison: "unchanged" would confirm a guess.
                self.error(row, "cost_not_allowed", column)
                continue
            if column.read_only:
                if not lay.same_cell(raw, column, card.value(column.key) if card else None):
                    self.warn(row, "read_only_ignored", column)
                continue
            if column.kind == "card":
                self._read_card_reference(plan, column, raw, fields)
                continue
            stored = card.value(column.key) if card else None
            if card and lay.same_cell(raw, column, stored):
                continue
            value = self._value(row, column, raw)
            if value is _BAD or _same(value, stored):
                continue
            plan.values[column.key] = value
            fields.append(self._shown(column, stored, value))
        if card is None and "name" not in plan.values and not self._is_failed(row):
            self.error(row, "name_missing")
        if self._is_failed(row):
            return None
        if card is not None and not fields:
            self.result.unchanged[row.sheet] += 1
            return None
        if card is not None and str(row.cells.get("version", "")).strip() != card.version:
            self.error(row, "changed_since_export")
            return None
        if not await self._may_write(row, card, type_key):
            return None
        action = "update" if card else "create"
        plan.change = RowChange(row.sheet, row.number, "card", action, plan.name, fields, row.file)
        return plan

    def _read_card_reference(
        self, plan: _CardPlan, column: lay.Column, raw: Any, fields: list[FieldChange]
    ) -> None:
        text = str(raw).strip()
        stored = getattr(plan.card, f"{column.key}_id") if plan.card else None
        shown = self.before.shown(stored) if stored in self.land.cards else None
        if text == lay.CLEAR:
            if stored is not None and shown is None:
                # Not shown to this reader, so not theirs to remove either.
                self.error(plan.raw, "reference_hidden", column)
            elif stored is not None:
                plan.refs[column.key] = None
                fields.append(FieldChange(column.label, shown, None))
            return
        if shown is not None and text.casefold() == shown.casefold():
            return
        try:
            if stored is not None and self.before.find(plan.type, text) == stored:
                return
        except CardReferenceError:
            pass  # reported when the reference is resolved
        plan.refs[column.key] = text
        fields.append(FieldChange(column.label, shown, text))

    def _value(self, row: RawRow, column: lay.Column, raw: Any) -> Any:
        if isinstance(raw, str) and raw.strip() == lay.CLEAR:
            # A yes/no field may be unset even when required, as on the card.
            required = column.required and column.kind != "boolean"
            if required or column.key == "architecture_state":
                self.error(row, "cannot_be_empty", column)
                return _BAD
            return None
        try:
            return lay.from_cell(column, raw)
        except lay.CellError as exc:
            self.error(row, exc.code, column, **exc.params)
            return _BAD

    def _shown(self, column: lay.Column, old: Any, new: Any) -> FieldChange:
        return FieldChange(
            column.label,
            _plain(lay.to_cell(column, old, self.lang)),
            _plain(lay.to_cell(column, new, self.lang)),
        )

    def _is_failed(self, row: RawRow) -> bool:
        return row.place in self._failed

    async def _sees_costs(self, card_id: uuid.UUID | None, type_key: str) -> bool:
        """Of an existing card, or of any new card of the type."""
        key = card_id if card_id in self.land.cards else type_key
        if key not in self._costs:
            self._costs[key] = (
                await PermissionService.can_view_costs(self.db, self.user, key)
                if isinstance(key, uuid.UUID)
                else await PermissionService.has_app_permission(
                    self.db, self.user, "costs.view", card_type_key=type_key
                )
            )
        return self._costs[key]

    async def _may_write(self, row: RawRow, card: CardRow | None, type_key: str) -> bool:
        if card is None:
            allowed = await PermissionService.has_app_permission(
                self.db, self.user, "inventory.create", card_type_key=type_key
            )
        else:
            allowed = await PermissionService.check_permission(
                self.db, self.user, "inventory.edit", card.id, "card.edit", card_type_key=type_key
            )
        if not allowed:
            self.error(row, "create_not_allowed" if card is None else "edit_not_allowed")
        return allowed

    def _refuse_repeated_cards(self, plans: list[_CardPlan]) -> None:
        first: dict[tuple, _CardPlan] = {}
        for plan in list(plans):
            key = (
                (plan.card.id,)
                if plan.card
                else (plan.type, plan.name.casefold(), (plan.refs.get("parent") or "").casefold())
            )
            if earlier := first.setdefault(key, plan):
                if earlier is plan:
                    continue
                if earlier.raw.file == plan.raw.file:
                    self.error(plan.raw, "row_repeated", other=earlier.raw.number)
                elif plan.card is None:
                    continue  # settled when the second one is about to be added
                elif (earlier.values, earlier.refs) == (plan.values, plan.refs):
                    self.result.unchanged[plan.raw.sheet] += 1
                else:
                    self._conflict(plan.raw, earlier.raw)
                plans.remove(plan)

    def _conflict(self, row: RawRow, other: RawRow) -> None:
        """Two files change the same thing differently: one has to give way."""
        if self._decision(row) == LEAVE_OUT:
            self.result.unchanged[row.sheet] += 1
        else:
            self.error(row, "row_conflict", other=other.number, sheet=self._place_of(other, row))

    # -- writing cards -------------------------------------------------------

    async def _create(self, plans: list[_CardPlan]) -> None:
        waiting = [p for p in plans if p.card is None]
        patient = True
        while waiting:
            index = Index(self.now)
            left: list[_CardPlan] = []
            for plan in waiting:
                parent = plan.refs.get("parent")
                # A parent that is itself a later row of this workbook.
                if parent and patient and self._names_one_of(parent, plan, waiting):
                    left.append(plan)
                    continue
                await self._create_one(plan, index)
            if len(left) == len(waiting):
                patient = False  # the rows name each other: say so, row by row
            waiting = left

    @staticmethod
    def _names_one_of(text: str, plan: _CardPlan, rows: Iterable[_CardPlan]) -> bool:
        wanted = {unescape_whole(text).casefold(), *(s.casefold() for s in decode_ref(text)[-1:])}
        return any(
            other is not plan and other.type == plan.type and other.name.casefold() in wanted
            for other in rows
        )

    async def _create_one(self, plan: _CardPlan, index: Index) -> None:
        row, values = plan.raw, plan.values
        parent_id: uuid.UUID | None = None
        if plan.refs.get("parent"):
            parent_id = self._find(row, "parent", plan.type, plan.refs["parent"], index)
            if parent_id is None:
                return
        alike = self._named.get((plan.type, plan.name.casefold()), [])
        twin = next((c for c in alike if c.parent_id == parent_id), None)
        if twin is not None:
            self._already_there(plan, twin)
            return
        if alike:
            self.warn(row, "card_similar", name=alike[0].name)
        fresh = _with(CardRow(uuid.uuid4(), plan.type, plan.name), values)
        try:
            async with self.db.begin_nested():
                card = await card_write_service.create_card(
                    self.db,
                    self.actor,
                    type_key=plan.type,
                    name=plan.name,
                    subtype=fresh.subtype,
                    description=fresh.description,
                    parent_id=parent_id,
                    lifecycle=dict(fresh.lifecycle),
                    attributes=dict(fresh.attributes),
                    alias=fresh.alias,
                    architecture_state=fresh.architecture_state,
                    change_type=fresh.change_type,
                    strict_attributes=True,
                    dry_run=self.dry_run,
                )
                plan.id = card.id
        except HTTPException as exc:
            self.refused(row, exc)
            return
        except SQLAlchemyError:
            self.error(row, "refused")
            return
        self.now[plan.id] = replace(fresh, id=plan.id, parent_id=parent_id)
        self._remember(self.now[plan.id])
        self._made[plan.id] = row
        assert plan.change is not None
        self.result.changes.append(plan.change)

    def _already_there(self, plan: _CardPlan, twin: CardRow) -> None:
        """A row that would add a card a second time."""
        row = plan.raw
        decision = self._decision(row)
        first = self._made.get(twin.id)
        if decision == SAME:
            self._fills.append((plan, twin.id))
        elif decision == LEAVE_OUT:
            self.result.unchanged[row.sheet] += 1
        elif first is not None and first.file != row.file:
            place = self._place_of(first, row)
            self.error(row, "card_in_other_file", name=twin.name, sheet=place, other=first.number)
        else:
            self.error(row, "card_exists", id=str(twin.id), name=twin.name)

    async def _fill(self) -> None:
        """Give a card that is already there what a row adds to its empty
        fields. A value that differs is reported, and the stored one stays."""
        for plan, card_id in self._fills:
            row, card = plan.raw, self.now[card_id]
            taken: dict[str, Any] = {}
            fields: list[FieldChange] = []
            for column in self.land.layout.cards[plan.type]:
                if column.key == "name" or column.key not in plan.values:
                    continue
                if column.cost and not await self._sees_costs(card_id, plan.type):
                    # Before any comparison: "kept" would confirm a guess.
                    self.error(row, "cost_not_allowed", column)
                    continue
                value, stored = plan.values[column.key], card.value(column.key)
                if stored in _EMPTY:
                    taken[column.key] = value
                    fields.append(self._shown(column, None, value))
                elif not _same(value, stored):
                    self._kept(row, column, stored, value)
            successor = await self._fill_successor(plan, card, fields)
            if self._is_failed(row):
                continue
            if not fields:
                self.result.unchanged[row.sheet] += 1
                continue
            if card_id not in self._made and not await self._may_write(row, card, plan.type):
                continue
            after = _with(card, taken)
            held = await self.db.get(Card, card_id)
            assert held is not None and plan.change is not None
            payload: dict[str, Any] = {k: v for k, v in taken.items() if k in _COLUMNS}
            for name in ("attributes", "lifecycle"):
                own = {k: v for k, v in taken.items() if k.startswith(f"{name}.")}
                if own:
                    # Over what is stored now, calculated fields included.
                    payload[name] = _merged(getattr(held, name) or {}, own, f"{name}.")
            if successor is not None:
                payload["successor_id"] = str(successor)
                after = replace(after, successor_id=successor)
            if await self._save(row, card_id, payload):
                self.now[card_id] = after
                self.result.changes.append(replace(plan.change, action="update", fields=fields))

    async def _fill_successor(
        self, plan: _CardPlan, card: CardRow, fields: list[FieldChange]
    ) -> uuid.UUID | None:
        """The successor the row adds, when the card has none."""
        text = plan.refs.get("successor")
        if not text:
            return None
        index = Index(self.now)
        found = self._find(plan.raw, "successor", plan.type, text, index)
        if found is None or found == card.successor_id:
            return None
        column = lay.Column("successor", lay.WORDS["successor"])
        if card.successor_id is not None:
            shown = index.shown(card.successor_id) if card.successor_id in self.now else None
            self.warn(plan.raw, "value_kept", column, stored=shown or lay.NO_ACCESS, value=text)
            return None
        fields.append(FieldChange(column.label, None, text))
        return found

    def _kept(self, row: RawRow, column: lay.Column, stored: Any, value: Any) -> None:
        shown = self._shown(column, stored, value)
        self.warn(row, "value_kept", column, stored=str(shown.old), value=str(shown.new))

    async def _update(self, plans: list[_CardPlan]) -> None:
        updates = [p for p in plans if p.card is not None]
        names = {
            p.card.id: replace(p.card, name=p.values["name"])
            for p in updates
            if p.card and "name" in p.values
        }
        # A parent or successor may be named as it was exported, or as the
        # workbook renames it.
        index = Index({**self.now, **names})
        for plan in updates:
            card = plan.card
            assert card is not None and plan.change is not None
            links = self._links_of(plan, index)
            if links is None:
                continue
            after = _with(card, plan.values)
            payload: dict[str, Any] = {
                name: getattr(after, name)
                for name in _COLUMNS
                if getattr(after, name) != getattr(card, name)
            }
            for name in ("attributes", "lifecycle"):
                if getattr(after, name) != getattr(card, name):
                    payload[name] = dict(getattr(after, name))
            payload.update({key: str(v) if v else None for key, v in links.items()})
            if await self._save(plan.raw, card.id, payload):
                self.now[card.id] = replace(after, **links)
                self.result.changes.append(plan.change)

    async def _set_new_successors(self, plans: list[_CardPlan]) -> None:
        index = Index(self.now)
        for plan in plans:
            text = plan.refs.get("successor")
            if plan.card is not None or plan.id is None or not text:
                continue
            found = self._find(plan.raw, "successor", plan.type, text, index)
            if found and await self._save(plan.raw, plan.id, {"successor_id": str(found)}):
                self.now[plan.id] = replace(self.now[plan.id], successor_id=found)

    def _links_of(self, plan: _CardPlan, index: Index) -> dict[str, Any] | None:
        out: dict[str, Any] = {}
        for key, text in plan.refs.items():
            found = self._find(plan.raw, key, plan.type, text, index) if text else None
            if text and found is None:
                return None
            out[f"{key}_id"] = found
        return out

    async def _save(self, row: RawRow, card_id: uuid.UUID, payload: dict[str, Any]) -> bool:
        try:
            async with self.db.begin_nested():
                card = await self.db.get(Card, card_id)
                if card is None:
                    self.error(row, "card_not_found", value=str(card_id))
                    return False
                await card_write_service.update_card(
                    self.db,
                    self.actor,
                    card,
                    payload,
                    dry_run=self.dry_run,
                    deferred_notifications=self.result.notifications,
                )
        except HTTPException as exc:
            self.refused(row, exc)
            return False
        except SQLAlchemyError:
            self.error(row, "refused")
            return False
        return True

    def _find(
        self, row: RawRow, key: str, type_key: str, text: str | None, now: Index
    ) -> uuid.UUID | None:
        """The card a cell names, as it was exported or as it is called now."""
        column = lay.Column(key, lay.WORDS[key])
        assert text is not None
        try:
            was = self.before.find(type_key, text)
        except CardReferenceError as exc:
            self.error(row, exc.code, column, **exc.params)
            return None
        try:
            found = now.find(type_key, text)
        except CardReferenceError as exc:
            if was is None:
                self.error(row, exc.code, column, **exc.params)
            return was
        if was and found and was != found:
            cards = f"{now.shown(was)} #{was}; {now.shown(found)} #{found}"
            self.error(row, "reference_ambiguous", column, value=text, cards=cards)
            return None
        if was is None and found is None:
            names = self.land.layout.types[type_key]
            last = (decode_ref(text) or [text])[-1].strip().casefold()
            cause = self._new_rows.get((type_key, last))
            if cause is not None and self._is_failed(cause):
                # Nothing to correct here: the card's own row is refused.
                self.error(
                    row,
                    "card_row_failed",
                    column,
                    value=text,
                    sheet=self._place_of(cause, row),
                    other=cause.number,
                )
            else:
                self.error(row, "reference_missing", column, value=text, type=names)
        return was or found

    # -- relationships -------------------------------------------------------

    async def _links(self, rows: list[RawRow]) -> None:
        if not rows:
            return
        allowed = await PermissionService.has_app_permission(self.db, self.user, "relations.manage")
        index = Index(self.now)
        held = {(x.type, x.source_id, x.target_id): x for x in self.land.links.values()}
        seen: dict[tuple, tuple[RawRow, RelationBulkOperation, RowChange | None]] = {}
        operations: list[RelationBulkOperation] = []
        changes: dict[int, tuple[RawRow, RowChange]] = {}
        for number, row in enumerate(rows):
            planned = await self._read_link(row, index, held)
            if planned is None:
                continue
            operation, change = planned
            key = (operation.type, operation.source.id, operation.target.id)
            if key in seen:
                first, earlier, earlier_change = seen[key]
                if first.file == row.file:
                    self.error(row, "row_repeated", other=first.number)
                    continue
                # A relationship between two departments is in both files.
                if change is None or _alike(operation, earlier):
                    self.result.unchanged[row.sheet] += 1
                    continue
                if earlier_change is not None:
                    self._conflict(row, first)
                    continue
            seen[key] = (row, operation, change)
            if change is None:
                self.result.unchanged[row.sheet] += 1
            elif not allowed:
                self.error(row, "relationship_not_allowed")
            else:
                # Row numbers repeat across files.
                operations.append(operation.model_copy(update={"row_index": number}))
                changes[number] = (row, change)
                if change.action == "create":
                    source, target = operation.source.id, operation.target.id
                    self._made_links.append((operation.type, uuid.UUID(source), uuid.UUID(target)))
        if not operations:
            return
        from app.api.v1.relations import apply_relation_operations

        outcomes, *_ = await apply_relation_operations(
            self.db,
            operations,
            actor_id=self.user.id,
            dry_run=self.dry_run,
            read_scope=self.scope,
            cost_guard_user=self.user,
        )
        for outcome in outcomes:
            row, change = changes[outcome.row_index]
            if outcome.status == "failed":
                self.error(
                    row,
                    outcome.error_code or "refused",
                    message=outcome.error,
                    **(outcome.error_params or {}),
                )
            else:
                self.result.changes.append(change)

    async def _read_link(
        self, row: RawRow, index: Index, held: Mapping[tuple, LinkRow]
    ) -> tuple[RelationBulkOperation, RowChange | None] | None:
        cells = row.cells
        link: LinkRow | None = None
        if lay.RELATIONSHIPS in cells:
            link = self.land.links.get(lay.as_uuid(cells[lay.RELATIONSHIPS]) or uuid.UUID(int=0))
            if link is None:
                self.error(row, "relationship_not_found", value=str(cells[lay.RELATIONSHIPS]))
                return None
        rt = (
            self.land.layout.relationship_types[link.type]
            if link is not None and "type" not in cells
            else self.land.layout.find_relationship_type(str(cells.get("type", "")))
        )
        if rt is None:
            code = "relationship_type_unknown" if "type" in cells else "relationship_incomplete"
            self.error(row, code, value=str(cells.get("type", "")))
            return None
        if link is None and self._reversed(rt, cells, index):
            self.error(
                row,
                "relationship_reversed",
                relation=rt.text,
                source=self.land.layout.types[rt.source_type],
                target=self.land.layout.types[rt.target_type],
            )
            return None
        ends: list[uuid.UUID] = []
        for key, type_key in (("source", rt.source_type), ("target", rt.target_type)):
            found: uuid.UUID | None = None
            if key in cells:
                found = self._find(row, key, type_key, str(cells[key]).strip(), index)
            elif link is not None:
                found = getattr(link, f"{key}_id")
            else:
                self.error(row, "relationship_incomplete")
            if found is None:
                return None
            ends.append(found)
        if link is not None and (link.type, link.source_id, link.target_id) != (rt.key, *ends):
            self.error(row, "relationship_ends_changed")
            return None
        recorded = held.get((rt.key, *ends)) if link is None else None
        if recorded is not None and self.collection is None:
            self.error(row, "relationship_exists", id=str(recorded.id))
            return None
        read = await self._link_values(row, rt, link, ends[0])
        if read is None:
            return None
        values, fields = read
        if link is not None and fields:
            if str(cells.get("version", "")).strip() != link.version:
                self.error(row, "changed_since_export")
                return None
        if recorded is not None:
            added = self._add_to_link(row, rt, recorded, values)
            if added is None:
                return None
            link, (values, fields) = recorded, added
        attributes = _merged(link.attributes if link else {}, values, "attributes.")
        lifecycle = _merged(link.lifecycle if link else {}, values, "lifecycle.")
        operation = RelationBulkOperation(
            row_index=row.number,
            type=rt.key,
            source=RelationRefInput(id=str(ends[0])),
            target=RelationRefInput(id=str(ends[1])),
            attributes=attributes,
            lifecycle=lifecycle,
            description=(values["description"] or "") if "description" in values else None,
        )
        if link is not None and not fields:
            return operation, None
        name = f"{index.cards[ends[0]].name} → {index.cards[ends[1]].name}"
        action = "update" if link else "create"
        what = FieldChange(lay.WORDS["type"], None, rt.text[self.lang])
        shown = fields if link else [what, *fields]
        return operation, RowChange(
            row.sheet, row.number, "relationship", action, name, shown, row.file
        )

    def _add_to_link(
        self, row: RawRow, rt: lay.RelationshipType, recorded: LinkRow, values: dict[str, Any]
    ) -> tuple[dict[str, Any], list[FieldChange]] | None:
        """What a row adds to a relationship that is already recorded. One that
        says nothing new needs no decision."""
        columns = {c.key: c for c in lay.relationship_columns([rt])} | rt.columns
        taken = {k: v for k, v in values.items() if recorded.value(k) in _EMPTY}
        differs = [
            k for k, v in values.items() if k not in taken and not _same(v, recorded.value(k))
        ]
        decision = self._decision(row)
        if not (taken or differs) or decision == LEAVE_OUT:
            return {}, []
        if decision != SAME:
            self.error(row, "relationship_exists", id=str(recorded.id))
            return None
        for key in differs:
            self._kept(row, columns[key], recorded.value(key), values[key])
        return taken, [self._shown(columns[k], None, v) for k, v in taken.items()]

    async def _link_values(
        self, row: RawRow, rt: lay.RelationshipType, link: LinkRow | None, source: uuid.UUID
    ) -> tuple[dict[str, Any], list[FieldChange]] | None:
        """The values a row sets, compared with ``link`` when it names one."""
        values: dict[str, Any] = {}
        fields: list[FieldChange] = []
        shared = lay.relationship_columns([rt])
        own = {c.key: c for c in shared} | rt.columns
        skipped = {lay.RELATIONSHIPS, "type", "source", "target", "version"}
        for key, raw in row.cells.items():
            if key in skipped or raw in lay.UNCHANGED:
                continue
            column = own.get(key)
            if column is None or (key.startswith("lifecycle.") and not rt.dated):
                code = "dates_not_for_type" if column else "attribute_not_for_type"
                label = column or self._any_column(key)
                self.error(row, code, label, relation=rt.text)
                continue
            if column.cost and not await self._sees_costs(source, rt.source_type):
                self.error(row, "cost_not_allowed", column)
                continue
            stored = link.value(key) if link else None
            if link and lay.same_cell(raw, column, stored):
                continue
            value = self._value(row, column, raw)
            if value is _BAD or _same(value, stored):
                continue
            values[key] = value
            fields.append(self._shown(column, stored, value))
        return None if self._is_failed(row) else (values, fields)

    async def _warn_unowned(self) -> None:
        """Point out new cards the department would not find among its own."""
        if self.collection is None:
            return
        types = await unit_ownership.ownership_types(self.db)
        owners: dict[uuid.UUID, set[uuid.UUID]] = {}
        for type_key, source, target in self._made_links:
            if type_key in types:
                owners.setdefault(target, set()).add(source)
        units = {
            file: unit_ownership.with_units_below(unit, self.now.values())
            for file, unit in self.collection.units.items()
        }
        own_type = semantics.type_key("organization")
        for card_id, row in self._made.items():
            type_key = self.now[card_id].type
            if type_key == own_type:
                linked = card_id in units[row.file]
            elif type_key in types.values():
                linked = bool(owners.get(card_id, set()) & units[row.file])
            else:
                continue  # no unit can own it
            if not linked:
                self.warn(row, "not_linked_to_unit", unit=self.collection.names[row.file])

    def _reversed(self, rt: lay.RelationshipType, cells: Mapping[str, Any], index: Index) -> bool:
        """Whether both cards exist, each in the other's column."""
        if rt.source_type == rt.target_type or not {"source", "target"} <= cells.keys():
            return False

        def fits(type_key: str, end: str) -> bool:
            try:
                return index.find(type_key, str(cells[end]).strip()) is not None
            except CardReferenceError:
                return True  # several cards fit

        return (
            not fits(rt.source_type, "source")
            and not fits(rt.target_type, "target")
            and fits(rt.target_type, "source")
            and fits(rt.source_type, "target")
        )

    def _any_column(self, key: str) -> lay.Column | None:
        for rt in self.land.layout.relationship_types.values():
            if key in rt.columns:
                return rt.columns[key]
        return None


# ---------------------------------------------------------------------------
# Values
# ---------------------------------------------------------------------------

_BAD = object()
#: What counts as nothing stored. ``False`` and 0 are values.
_EMPTY: tuple[Any, ...] = (None, "", [])
#: Plain columns of a card a workbook writes, besides the JSON ones.
_COLUMNS = ("name", "description", "alias", "subtype", "architecture_state", "change_type")


def _same(value: Any, stored: Any) -> bool:
    if value is None:
        return stored in _EMPTY
    if isinstance(value, bool) != isinstance(stored, bool):
        return False
    return bool(value == stored)


def _alike(one: RelationBulkOperation, other: RelationBulkOperation) -> bool:
    return (one.attributes, one.lifecycle, one.description) == (
        other.attributes,
        other.lifecycle,
        other.description,
    )


def _plain(value: Any) -> Any:
    return value.isoformat() if isinstance(value, date) else value


def _merged(stored: Mapping, values: Mapping[str, Any], prefix: str) -> dict[str, Any]:
    """The stored dict with this row's changes; a cleared key is gone."""
    out = dict(stored)
    for key, value in values.items():
        if key.startswith(prefix):
            name = key.removeprefix(prefix)
            if value is None or value == []:
                out.pop(name, None)
            else:
                out[name] = value
    return out


def _with(card: CardRow, values: Mapping[str, Any]) -> CardRow:
    """The card with a row's values on it."""
    return replace(
        card,
        **{name: values[name] for name in _COLUMNS if name in values},
        attributes=_merged(card.attributes, values, "attributes."),
        lifecycle=_merged(card.lifecycle, values, "lifecycle."),
    )
