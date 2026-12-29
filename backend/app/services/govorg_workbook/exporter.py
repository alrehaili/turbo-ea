"""Writes the GovOrg workbook. Reading is done before, so the file is built
without a database connection."""

from __future__ import annotations

import io
import uuid
from collections.abc import Callable, Collection, Iterable, Sequence
from dataclasses import dataclass, field
from typing import Any, Protocol

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.worksheet.worksheet import Worksheet
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User
from app.services import govorg_metamodel, unit_ownership
from app.services.card_read_scope import CardReadScope
from app.services.cost_redaction import CostView
from app.services.data_model import card_link
from app.services.govorg_workbook import layout as lay
from app.services.govorg_workbook.landscape import Index, Landscape
from app.services.permission_service import PermissionService

# Rows a drop-down reaches below the last exported one.
_SPARE_ROWS = 2_000

_HEAD_FILL = PatternFill("solid", fgColor="1F3864")
_LOCKED_FILL = PatternFill("solid", fgColor="7F7F7F")
_LOCKED_FONT = Font(color="7F7F7F")

_GUIDE: tuple[lay.Labels, ...] = (
    lay._l(
        "Each building block has its own sheet. Every relationship is one row of the sheet "
        "Relationships, so two cards can be linked in several ways.",
        "لكل عنصر بنائي ورقة خاصة. وكل علاقة سطر في ورقة العلاقات، "
        "فيمكن ربط بطاقتين بأكثر من علاقة.",
    ),
    lay._l(
        "The sheet Columns says for every column whether it is required, what to write and which "
        "values are allowed. The sheet Relationship types says which building block belongs in "
        "From and which in To, and which columns each relationship has.",
        "توضح ورقة الأعمدة لكل عمود هل هو مطلوب وما يُكتب فيه والقيم المسموح بها. وتوضح ورقة "
        "أنواع العلاقات أي عنصر بنائي يُكتب في عمود «من» وأيها في عمود «إلى»، وأعمدة كل علاقة.",
    ),
    lay._l(
        "An empty cell changes nothing. To remove a value, type [clear] in its cell.",
        "الخلية الفارغة لا تغيّر شيئًا. لإزالة قيمة اكتب [clear] في خليتها.",
    ),
    lay._l(
        "Deleting a row deletes nothing. Archive cards and remove relationships in the "
        "application.",
        "حذف سطر لا يحذف شيئًا. أرشفة البطاقات وإزالة العلاقات تكون في التطبيق.",
    ),
    lay._l(
        "To add a card or a relationship, fill a new row and leave its ID empty. One that is "
        "already recorded is refused, not added again.",
        "لإضافة بطاقة أو علاقة املأ سطرًا جديدًا واترك المعرّف فارغًا. "
        "والمسجّلة من قبل تُرفض ولا تُضاف مرة أخرى.",
    ),
    lay._l(
        "Write another card by its name, or by its path when it has a parent: Parent / Child. "
        "When several cards fit, add # and the card ID.",
        "اكتب البطاقة الأخرى باسمها، أو بمسارها إن كان لها أصل: الأصل / الفرع. "
        "وإن انطبق ذلك على أكثر من بطاقة فأضف # ثم معرّف البطاقة.",
    ),
    lay._l(
        "Columns with a grey heading are for reading only. Leave the last column as it is: a card "
        "changed in the application after this export is refused instead of overwritten.",
        "الأعمدة ذات العنوان الرمادي للقراءة فقط. اترك العمود الأخير كما هو: "
        "البطاقة التي تغيّرت في التطبيق بعد هذا التصدير تُرفض ولا تُستبدل.",
    ),
    lay._l(
        "[no access] marks a value you are not allowed to see. It stays as it is.",
        "تدل [no access] على قيمة لا تملك صلاحية رؤيتها. وتبقى كما هي.",
    ),
    lay._l(
        "Separate several values with a semicolon. Write dates as year-month-day.",
        "افصل بين القيم المتعددة بفاصلة منقوطة (;). واكتب التواريخ على صورة سنة-شهر-يوم.",
    ),
    lay._l(
        "The import shows every change first. Nothing is written while the workbook has an error.",
        "يعرض الاستيراد كل التغييرات أولًا. ولا يُكتب شيء ما دام في المصنف خطأ.",
    ),
)
_COLLECTOR_GUIDE = lay._l(
    "This workbook collects only the building blocks listed below. A relationship can also name a "
    "card of another building block, when that card is already in the application.",
    "يجمع هذا المصنف العناصر البنائية المذكورة أدناه فقط. ويمكن لعلاقة أن تذكر أيضًا بطاقة من "
    "عنصر بنائي آخر إذا كانت البطاقة مسجّلة في التطبيق.",
)
_DEPARTMENT_GUIDE = lay._l(
    "Department: {unit}. Link every card you add to its unit on the sheet of relationships, so "
    "that it counts for the department.",
    "الإدارة: {unit}. اربط كل بطاقة تضيفها بوحدتها في ورقة العلاقات "
    "حتى تُحتسب ضمن بيانات هذه الإدارة.",
)
_COUNT_HEADINGS = (
    lay._l("Sheet", "الورقة"),
    lay._l("Rows", "الأسطر"),
)
_HELD_IN = {
    "parent": lay._l("Parent column of the building block", "عمود الأصل في ورقة العنصر"),
    "successor": lay._l("Successor column of the building block", "عمود الخلف في ورقة العنصر"),
    "designer": lay._l("Data Model Designer", "مصمم نماذج البيانات"),
}
_ALWAYS = lay._l("Always", "دائمًا")
_TO_COMPLETE = lay._l("For a complete card", "لاكتمال البطاقة")
_BY_TYPE = lay._l("Depends on the relationship", "حسب العلاقة")
_OPTIONAL = lay._l("Optional", "اختياري")
_READ_ONLY = lay._l("Read only", "للقراءة فقط")
_HOW = {
    "text": lay._l("Text.", "نص."),
    "number": lay._l("A number, without unit or currency.", "رقم دون وحدة أو عملة."),
    "date": lay._l("A date: year-month-day.", "تاريخ: سنة-شهر-يوم."),
    "boolean": lay._l("Yes or No.", "نعم أو لا."),
    "single": lay._l("One value from the list.", "قيمة واحدة من القائمة."),
    "multi": lay._l(
        "One or more of the allowed values, separated by semicolons (;).",
        "قيمة أو أكثر من القيم المسموح بها، تفصل بينها فاصلة منقوطة (;).",
    ),
    "card": lay._l(
        "The name of a card, or its path: Parent / Child.",
        "اسم بطاقة أو مسارها: الأصل / الفرع.",
    ),
    "relationship": lay._l(
        "One relationship from the list. It names the building block of From, then of To.",
        "علاقة واحدة من القائمة. وهي تذكر العنصر البنائي لعمود «من» ثم لعمود «إلى».",
    ),
}
_ONLY_SOME = lay._l(
    "Only some relationships have it: see the sheet Relationship types.",
    "لبعض العلاقات فقط: راجع ورقة أنواع العلاقات.",
)
_SOURCE_HOW = lay._l(
    "The card the relationship starts from: the first building block in Relationship.",
    "البطاقة التي تبدأ منها العلاقة: العنصر البنائي الأول في عمود العلاقة.",
)
_TARGET_HOW = lay._l(
    "The card the relationship leads to: the last building block in Relationship.",
    "البطاقة التي تنتهي إليها العلاقة: العنصر البنائي الأخير في عمود العلاقة.",
)
_COLUMN_HEADINGS = (
    lay._l("Sheet", "الورقة"),
    lay._l("Column", "العمود"),
    lay._l("Required", "مطلوب"),
    lay._l("What to write", "ما يُكتب"),
    lay._l("Allowed values", "القيم المسموح بها"),
)
_LINK_HEADINGS = (
    lay._l("Relationship", "العلاقة"),
    lay._l("From (building block)", "من (العنصر البنائي)"),
    lay._l("To (building block)", "إلى (العنصر البنائي)"),
    lay._l("Dates", "التواريخ"),
    lay._l("Its own columns (* expected)", "أعمدتها الخاصة (* متوقَّع)"),
)
_CONTAINS = lay._l("Contains", "يحتوي على")
_REPLACES = lay._l("Replaces", "يحل محل")


@dataclass
class Sheet:
    key: str
    title: str
    columns: list[lay.Column]
    rows: list[list[Any]] = field(default_factory=list)


@dataclass(frozen=True)
class Department:
    """Whose cards a collector holds, and which assignment it answers."""

    #: Building blocks an organizational unit can own.
    ownable: frozenset[str]
    #: What the unit and the units below it own, those units included.
    owned: frozenset[uuid.UUID]
    #: Whether the cards no unit can own are in the file too.
    include_unowned: bool
    assignment: str
    name: str


@dataclass
class Export:
    lang: str
    sheets: list[Sheet]
    relationship_names: list[str]
    #: Relationship, from, to, dates, own columns — one line per type.
    relationship_guide: list[list[str]] = field(default_factory=list)
    cards: int = 0
    links: int = 0
    #: The names of the chosen building blocks; empty when all are in the file.
    chosen: list[str] = field(default_factory=list)
    department: Department | None = None


class TypesUnavailableError(ValueError):
    """A chosen building block does not exist, is hidden, or may not be seen."""


class UnitUnavailableError(ValueError):
    """The department is archived, or may not be seen."""


class Assignment(Protocol):
    """What a file needs to know of a ``CollectionAssignment``."""

    id: Any
    unit_card_id: Any
    include_unowned: Any


async def collect(
    db: AsyncSession,
    user: User,
    *,
    lang: str,
    blank: bool = False,
    types: Collection[str] = (),
    assignment: Assignment | None = None,
    with_costs: bool = True,
) -> Export:
    """Everything the workbook shows this reader; ``blank`` leaves the rows out.

    ``types`` makes a collector: only these building blocks, and the
    relationships with at least one end in them. The other end is still written
    by its path among all cards, so the import finds the same card again.
    ``assignment`` limits it further to the cards of one department
    (``unit_ownership``). ``with_costs=False`` leaves every cost out, for a file
    that somebody else will read.
    Raises :class:`TypesUnavailableError`.
    """
    scope = await CardReadScope.load(db, user)
    landscape = await Landscape.load(db, scope)
    layout = landscape.layout
    if missing := set(types) - set(layout.types):
        raise TypesUnavailableError(", ".join(sorted(missing)))
    covered = set(types) or set(layout.types)
    relationship_types = {
        key: rt
        for key, rt in layout.relationship_types.items()
        if rt.source_type in covered or rt.target_type in covered
    }
    department = await _department(db, landscape, assignment) if assignment else None
    included = {
        c.id
        for c in landscape.cards.values()
        if c.type in covered
        and (
            department is None
            or (
                c.id in department.owned
                if c.type in department.ownable
                else department.include_unowned
            )
        )
    }

    owned_here = included & department.owned if department else included

    def concerns(source: uuid.UUID, target: uuid.UUID) -> bool:
        """Whether a link belongs in the file. A card nobody owns brings only
        its links with other cards of the file, not those of other departments."""
        if department is None:
            return source in included or target in included
        return (
            source in owned_here
            or target in owned_here
            or (source in included and target in included)
        )

    cards = [] if blank else [c for c in landscape.cards.values() if c.id in included]
    links = (
        []
        if blank
        else [
            x
            for x in landscape.links.values()
            if x.type in relationship_types and concerns(x.source_id, x.target_id)
        ]
    )
    costs = await CostView.load(db, user, cards=cards, relations=links)
    index = Index(landscape.cards)
    titles = lay.sheet_titles(
        [
            *((key, lay.WORDS[key][lang]) for key in (lay.GUIDE, lay.RELATIONSHIPS, lay.NATIVE)),
            *((key, lay.WORDS[key][lang]) for key in (lay.COLUMNS, lay.LINKS)),
            (lay.LISTS, "Lists"),
            *((key, names[lang]) for key, names in layout.types.items() if key in covered),
        ]
    )

    sheets: list[Sheet] = []
    for type_key, all_columns in layout.cards.items():
        if type_key not in covered:
            continue
        may_cost = costs.sees_all or await PermissionService.has_app_permission(
            db, user, "costs.view", card_type_key=type_key
        )
        of_type = [c for c in cards if c.type == type_key]
        may_cost = with_costs and (may_cost or any(costs.sees(card.id) for card in of_type))
        columns = [c for c in all_columns if may_cost or not c.cost]
        sheet = Sheet(type_key, titles[type_key], columns)
        for card in of_type:
            sheet.rows.append(
                [_card_cell(c, card, landscape, index, costs.sees(card.id), lang) for c in columns]
            )
        sheets.append(sheet)

    relationship = Sheet(
        lay.RELATIONSHIPS,
        titles[lay.RELATIONSHIPS],
        [
            c
            for c in lay.relationship_columns(relationship_types.values())
            if with_costs or not c.cost
        ],
    )
    for link in links:
        rt = relationship_types[link.type]
        row: list[Any] = []
        for column in relationship.columns:
            if column.key == lay.RELATIONSHIPS:
                row.append(str(link.id))
            elif column.key == "type":
                row.append(rt.text[lang])
            elif column.key in ("source", "target"):
                row.append(index.shown(getattr(link, f"{column.key}_id")))
            elif column.attribute is not None:
                own = rt.columns.get(column.key)
                hidden = (
                    own is not None and own.cost and not (with_costs and costs.sees(link.source_id))
                )
                row.append(
                    lay.NO_ACCESS
                    if hidden
                    else own and lay.to_cell(own, link.value(column.key), lang)
                )
            else:
                row.append(lay.to_cell(column, link.value(column.key), lang))
        relationship.rows.append(row)

    native = Sheet(
        lay.NATIVE,
        titles[lay.NATIVE],
        [
            lay.Column(lay.NATIVE, lay.WORDS["held_in"], read_only=True),
            *(
                lay.Column(key, lay.WORDS[key], read_only=True)
                for key in ("source", "type", "target")
            ),
        ],
        [] if blank else await _native_rows(db, user, landscape, index, lang, concerns),
    )
    return Export(
        lang,
        [relationship, native, *sheets],
        [rt.text[lang] for rt in relationship_types.values()],
        [
            [
                rt.text[lang],
                layout.types[rt.source_type][lang],
                layout.types[rt.target_type][lang],
                lay.YES_NO[rt.dated][lang],
                "\n".join(_with_values(c, lang) for c in rt.columns.values()),
            ]
            for rt in relationship_types.values()
        ],
        len(cards),
        len(links),
        [names[lang] for key, names in layout.types.items() if key in covered] if types else [],
        department,
    )


async def _department(db: AsyncSession, landscape: Landscape, assignment: Assignment) -> Department:
    unit = landscape.cards.get(assignment.unit_card_id)
    if unit is None:
        raise UnitUnavailableError
    ownable, owned = await unit_ownership.owned_by(
        db, unit.id, landscape.cards.values(), landscape.links.values()
    )
    return Department(ownable, owned, assignment.include_unowned, str(assignment.id), unit.name)


def _card_cell(
    column: lay.Column, card: Any, landscape: Landscape, index: Index, sees_costs: bool, lang: str
) -> Any:
    if column.key.startswith(lay.CARD_SHEET):
        return str(card.id)
    if column.cost and not sees_costs:
        return lay.NO_ACCESS
    if column.kind == "card":
        linked = getattr(card, f"{column.key}_id")
        if linked is None:
            return None
        # Archived, or a card this reader may not see.
        return index.shown(linked) if linked in landscape.cards else lay.NO_ACCESS
    return lay.to_cell(column, card.value(column.key), lang)


async def _native_rows(
    db: AsyncSession,
    user: User,
    landscape: Landscape,
    index: Index,
    lang: str,
    concerns: Callable[[uuid.UUID, uuid.UUID], bool],
) -> list[list[Any]]:
    definition = govorg_metamodel.shipped_release().native
    verbs = {(n["source_type_key"], n["held_in"]): lay.labels_of(n) for n in definition}
    designer = {n["label"]: lay.labels_of(n) for n in definition if n["held_in"] == "data_model"}
    found: list[tuple[str, Any, lay.Labels, Any]] = []
    for card in landscape.cards.values():
        if card.parent_id in landscape.cards:
            verb = verbs.get((card.type, "hierarchy"), _CONTAINS)
            found.append(("parent", card.parent_id, verb, card.id))
        if card.successor_id in landscape.cards:
            verb = verbs.get((card.type, "successor"), _REPLACES)
            found.append(("successor", card.successor_id, verb, card.id))
    for link in await card_link.projected_links(db, user):
        if link.source_id in landscape.cards and link.target_id in landscape.cards:
            verb = designer[card_link.LABELS[link.type]["label"]]
            found.append(("designer", link.source_id, verb, link.target_id))
    return [
        [_HELD_IN[held][lang], index.shown(source), verb[lang], index.shown(target)]
        for held, source, verb, target in found
        if concerns(source, target)
    ]


# ---------------------------------------------------------------------------
# The file
# ---------------------------------------------------------------------------


def write(export: Export) -> bytes:
    book = Workbook()
    guide = book.active
    assert isinstance(guide, Worksheet)
    lists = _Lists(book, export.lang)
    _write_guide(guide, export)
    lang = export.lang
    _write_help(
        book,
        lay.COLUMNS,
        [h[lang] for h in _COLUMN_HEADINGS],
        (26, 30, 20, 60, 70),
        [
            [sheet.title, column.label[lang], *_explained(sheet, column, lang)]
            for sheet in export.sheets
            if sheet.key != lay.NATIVE
            for column in sheet.columns
        ],
        lang,
    )
    _write_help(
        book,
        lay.LINKS,
        [h[lang] for h in _LINK_HEADINGS],
        (60, 30, 30, 12, 70),
        export.relationship_guide,
        lang,
    )
    for sheet in export.sheets:
        _write_sheet(book.create_sheet(sheet.title), sheet, export, lists)
    book.move_sheet(lists.sheet, len(book.sheetnames))
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


def _with_values(column: lay.Column, lang: str) -> str:
    values = lay.allowed_text(column)[lang]
    name = column.label[lang] + (" *" if column.required else "")
    return f"{name}: {values}" if values else name


def _how(sheet: Sheet, column: lay.Column, lang: str) -> str:
    """How to fill a cell of this column, in one line."""
    if sheet.key == lay.RELATIONSHIPS and column.key in ("source", "target"):
        return (_SOURCE_HOW if column.key == "source" else _TARGET_HOW)[lang]
    text = _HOW[column.kind][lang]
    partial = column.attribute or column.key.startswith("lifecycle.")
    return f"{text} {_ONLY_SOME[lang]}" if sheet.key == lay.RELATIONSHIPS and partial else text


def _explained(sheet: Sheet, column: lay.Column, lang: str) -> list[str]:
    """Required, what to write, allowed values."""
    if column.read_only:
        return [_READ_ONLY[lang], "", ""]
    # An attribute may stay empty at first; the card then counts as incomplete.
    needed = _TO_COMPLETE if column.attribute else _ALWAYS
    if sheet.key == lay.RELATIONSHIPS and column.attribute:
        return [_BY_TYPE[lang], _how(sheet, column, lang), lay.allowed_text(column, 1_000)[lang]]
    return [
        (needed if column.required else _OPTIONAL)[lang],
        _how(sheet, column, lang),
        lay.allowed_text(column, 1_000)[lang],
    ]


def _write_help(
    book: Workbook,
    key: str,
    headings: list[str],
    widths: tuple[int, ...],
    rows: list[list[str]],
    lang: str,
) -> None:
    """A sheet for reading only; the import passes over it."""
    ws = book.create_sheet(lay.WORDS[key][lang])
    ws.sheet_view.rightToLeft = lang == "ar"
    ws.cell(lay.KEY_ROW, 1, key)
    ws.row_dimensions[lay.KEY_ROW].hidden = True
    _headings(ws, lay.HEADING_ROW, [(h, False) for h in headings])
    for number, width in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(number)].width = width
    for row, values in enumerate(rows, start=lay.FIRST_ROW):
        for number, value in enumerate(values, start=1):
            if value:
                cell = _put(ws, row, number, value[: lay.MAX_CELL])
                cell.alignment = Alignment(wrap_text=True, vertical="top")
    ws.freeze_panes = ws.cell(lay.FIRST_ROW, 1)
    if rows:
        last = get_column_letter(len(headings))
        ws.auto_filter.ref = f"A{lay.HEADING_ROW}:{last}{lay.HEADING_ROW + len(rows)}"


class _Lists:
    """The allowed values, one column per list on a hidden sheet: a drop-down
    written into the cell rule itself is limited to 255 characters."""

    def __init__(self, book: Workbook, lang: str) -> None:
        self.sheet = book.create_sheet("Lists")
        self.sheet.sheet_state = "hidden"
        self.sheet.cell(lay.KEY_ROW, 1, lay.LISTS)
        self.lang = lang
        self._ranges: dict[tuple[str, ...], str] = {}

    def range_of(self, values: Sequence[str]) -> str:
        key = tuple(values)
        if key not in self._ranges:
            column = len(self._ranges) + 1
            for offset, value in enumerate(key):
                _put(self.sheet, lay.HEADING_ROW + offset, column, value)
            letter = get_column_letter(column)
            last = lay.HEADING_ROW + len(key) - 1
            self._ranges[key] = f"Lists!${letter}${lay.HEADING_ROW}:${letter}${last}"
        return self._ranges[key]


def _put(ws: Worksheet, row: int, column: int, value: Any) -> Any:
    cell = ws.cell(row, column)
    cell.value = value
    if isinstance(value, str):
        # Text starting with "=" is text, never a formula.
        cell.data_type = "s"
    elif value is not None and not isinstance(value, (int, float)):
        cell.number_format = "yyyy-mm-dd"
    return cell


def _write_guide(ws: Worksheet, export: Export) -> None:
    lang = export.lang
    ws.title = lay.WORDS[lay.GUIDE][lang]
    ws.sheet_view.rightToLeft = lang == "ar"
    ws.cell(lay.KEY_ROW, 1, lay.GUIDE)
    ws.row_dimensions[lay.KEY_ROW].hidden = True
    ws.column_dimensions["A"].width = 100
    row = lay.HEADING_ROW
    if export.department is not None:
        # Read back when the file is returned, to tell whose answer it is.
        _put(ws, lay.KEY_ROW, 2, export.department.assignment)
        text = _DEPARTMENT_GUIDE[lang].format(unit=lay.clean_text(export.department.name))
        cell = _put(ws, row, 1, text)
        cell.font = Font(bold=True)
        cell.alignment = Alignment(wrap_text=True, vertical="top")
        row += 1
    for line in (_COLLECTOR_GUIDE, *_GUIDE) if export.chosen else _GUIDE:
        _put(ws, row, 1, line[lang]).alignment = Alignment(wrap_text=True, vertical="top")
        row += 1
    row += 1
    _headings(ws, row, [(h[lang], False) for h in _COUNT_HEADINGS])
    for sheet in export.sheets:
        row += 1
        cell = _put(ws, row, 1, sheet.title)
        title = sheet.title.replace("'", "''")
        cell.hyperlink = f"#'{title}'!A{lay.HEADING_ROW}"
        cell.font = Font(color="0563C1", underline="single")
        ws.cell(row, 2, len(sheet.rows))


def _headings(ws: Worksheet, row: int, headings: Iterable[tuple[str, bool]]) -> None:
    for number, (text, locked) in enumerate(headings, start=1):
        cell = _put(ws, row, number, text)
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = _LOCKED_FILL if locked else _HEAD_FILL
        cell.alignment = Alignment(wrap_text=True, vertical="center")


def _write_sheet(ws: Worksheet, sheet: Sheet, export: Export, lists: _Lists) -> None:
    lang = export.lang
    ws.sheet_view.rightToLeft = lang == "ar"
    for number, column in enumerate(sheet.columns, start=1):
        ws.cell(lay.KEY_ROW, number, column.key)
        wide = column.kind == "card" or column.key in ("name", "type", "source")
        width = 60 if column.key == "type" else 32 if wide else 20
        ws.column_dimensions[get_column_letter(number)].width = width
    ws.row_dimensions[lay.KEY_ROW].hidden = True
    _headings(
        ws,
        lay.HEADING_ROW,
        ((c.label[lang] + (" *" if c.required else ""), c.read_only) for c in sheet.columns),
    )
    for row, values in enumerate(sheet.rows, start=lay.FIRST_ROW):
        for number, value in enumerate(values, start=1):
            if value is None:
                continue
            cell = _put(ws, row, number, value)
            if sheet.columns[number - 1].read_only or value == lay.NO_ACCESS:
                cell.font = _LOCKED_FONT
    # The first heading a person fills stays in view: the name, or the ends.
    names = [n for n, c in enumerate(sheet.columns, start=1) if c.key in ("name", "target")]
    ws.freeze_panes = ws.cell(lay.FIRST_ROW, (names[0] if names else 0) + 1)
    if sheet.rows:
        last = get_column_letter(len(sheet.columns))
        ws.auto_filter.ref = f"A{lay.HEADING_ROW}:{last}{lay.HEADING_ROW + len(sheet.rows)}"
    if sheet.key == lay.NATIVE:
        return
    bottom = lay.HEADING_ROW + len(sheet.rows) + _SPARE_ROWS
    for number, column in enumerate(sheet.columns, start=1):
        if column.read_only:
            continue
        if column.kind == "relationship":
            values = export.relationship_names
        elif column.kind == "boolean":
            values = [lay.YES_NO[True][lang], lay.YES_NO[False][lang]]
        elif column.kind == "single":
            values = [str(lay.to_cell(column, o.key, lang)) for o in column.options]
        else:
            values = []
        # Without values the rule only shows its hint beside the selected cell.
        rule = (
            DataValidation("list", formula1=lists.range_of(values), allow_blank=True)
            if values
            else DataValidation(allow_blank=True)
        )
        rule.showInputMessage = True
        rule.promptTitle = column.label[lang][:32]
        hint = _how(sheet, column, lang)
        if column.kind == "multi":
            hint = f"{hint} {lay.allowed_text(column)[lang]}"
        rule.prompt = hint if len(hint) <= 255 else hint[:254] + "…"
        # [clear] must stay possible, so the list helps without refusing.
        rule.showErrorMessage = False
        letter = get_column_letter(number)
        rule.add(f"{letter}{lay.FIRST_ROW}:{letter}{bottom}")
        ws.add_data_validation(rule)
