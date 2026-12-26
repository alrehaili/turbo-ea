"""Sheets, columns and cell values of the GovOrg workbook.

Row 1 of every sheet holds technical keys and is hidden; row 2 the headings a
person reads. The import reads row 1 only, so a workbook in one language is
read whatever the reader's language is, and moving or deleting a column does
no harm.
"""

from __future__ import annotations

import math
import re
import uuid
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field, replace
from datetime import date, datetime
from typing import Any

from openpyxl.cell.cell import ERROR_CODES, ILLEGAL_CHARACTERS_RE

from app.models.card import ARCHITECTURE_STATES, CHANGE_TYPES
from app.models.card_type import CardType
from app.models.relation_type import RelationType
from app.services.cost_value import is_numeric_text
from app.services.data_model.card_link import CARD_TYPE as DATA_MODEL
from app.services.lifecycle import LIFECYCLE_PHASES, parse_lifecycle_date

LANGUAGES = ("en", "ar")
KEY_ROW, HEADING_ROW, FIRST_ROW = 1, 2, 3

# What a cell may hold instead of a value. The same words in both languages:
# they are typed and compared, not read.
CLEAR = "[clear]"
NO_ACCESS = "[no access]"
TOO_LONG = "[too long for Excel]"
UNCHANGED = frozenset({NO_ACCESS, TOO_LONG})
MAX_CELL = 32_767

Labels = dict[str, str]


def _l(en: str, ar: str) -> Labels:
    return {"en": en, "ar": ar}


WORDS: dict[str, Labels] = {
    "id": _l("Card ID", "معرّف البطاقة"),
    "reference": _l("Reference", "المرجع"),
    "name": _l("Name", "الاسم"),
    "name.ar": _l("Name (Arabic)", "الاسم (بالعربية)"),
    "description": _l("Description", "الوصف"),
    "description.ar": _l("Description (Arabic)", "الوصف (بالعربية)"),
    "alias": _l("Alias", "الاسم البديل"),
    "alias.ar": _l("Alias (Arabic)", "الاسم البديل (بالعربية)"),
    "subtype": _l("Subtype", "النوع الفرعي"),
    "parent": _l("Parent", "الأصل"),
    "successor": _l("Successor", "الخلف"),
    "lifecycle.plan": _l("Plan date", "تاريخ التخطيط"),
    "lifecycle.phaseIn": _l("Phase In date", "تاريخ الإدخال التدريجي"),
    "lifecycle.active": _l("Active date", "تاريخ التفعيل"),
    "lifecycle.phaseOut": _l("Phase Out date", "تاريخ الإخراج التدريجي"),
    "lifecycle.endOfLife": _l("End of Life date", "تاريخ نهاية العمر"),
    "architecture_state": _l("Architecture State", "حالة البنية"),
    "change_type": _l("Change Type", "نوع التغيير"),
    "version": _l("Exported version", "نسخة التصدير"),
    "relation_id": _l("Relationship ID", "معرّف العلاقة"),
    "type": _l("Relationship", "العلاقة"),
    "source": _l("From", "من"),
    "target": _l("To", "إلى"),
    "held_in": _l("Where to change it", "أين تُعدَّل"),
    "relationships": _l("Relationships", "العلاقات"),
    "native": _l("Built-in relationships", "العلاقات المدمجة"),
    "guide": _l("Guide", "الدليل"),
    "columns": _l("Columns", "الأعمدة"),
    "links": _l("Relationship types", "أنواع العلاقات"),
}
_STATE_LABELS = {
    "current": _l("Current", "الوضع الراهن"),
    "transition": _l("Transition", "انتقالية"),
    "target": _l("Target", "مستهدفة"),
}
_CHANGE_LABELS = {
    "create": _l("Create", "إنشاء"),
    "modify": _l("Modify", "تعديل"),
    "replace": _l("Replace", "استبدال"),
    "retire": _l("Retire", "سحب من الخدمة"),
    "consolidate": _l("Consolidate", "دمج"),
}
YES_NO = {True: _l("Yes", "نعم"), False: _l("No", "لا")}
_TRUE = frozenset({"yes", "true", "1", "نعم"})
_FALSE = frozenset({"no", "false", "0", "لا"})

RELATIONSHIPS, NATIVE, GUIDE, LISTS = "relationships", "native", "guide", "lists"
#: Two sheets that explain the others: every column, every relationship type.
COLUMNS, LINKS = "columns", "links"
#: Sheets written for the reader. The import passes over them.
HELP = (GUIDE, COLUMNS, LINKS, LISTS)
CARD_SHEET = "card:"

# Field type of the metamodel → kind of cell. A type that is not listed (one an
# extension adds) has no column.
_KINDS = {
    "text": "text",
    "multiline_text": "text",
    "url": "text",
    "number": "number",
    "cost": "number",
    "percentage": "number",
    "date": "date",
    "boolean": "boolean",
    "single_select": "single",
    "multiple_select": "multi",
}
_MAX_LENGTH = {"name": 500, "name.ar": 500, "alias": 500, "alias.ar": 500}


class CellError(ValueError):
    """A cell the import cannot read. ``code`` names the reason."""

    def __init__(self, code: str, **params: Any) -> None:
        super().__init__(code)
        self.code = code
        self.params = params


@dataclass(frozen=True)
class Option:
    key: str
    label: Labels


@dataclass(frozen=True)
class Column:
    key: str
    label: Labels
    kind: str = "text"
    options: tuple[Option, ...] = ()
    #: Written for the reader; a different value in the cell is not imported.
    read_only: bool = False
    required: bool = False
    cost: bool = False

    @property
    def attribute(self) -> str | None:
        return self.key.removeprefix("attributes.") if "attributes." in self.key else None


def labels_of(entity: Any, attribute: str = "label") -> Labels:
    """The ``en`` / ``ar`` names of a metamodel row, field or option."""
    get = entity.get if isinstance(entity, Mapping) else lambda k, d=None: getattr(entity, k, d)
    base = str(get(attribute) or get("key") or "")
    held: Mapping[str, Any] = get("translations") or {}
    # A row nests by property; a field or option is flat ({"ar": "…"}).
    nested = held.get(attribute)
    names = nested if isinstance(nested, Mapping) else held
    return {lang: str(names.get(lang) or base) for lang in LANGUAGES}


def _options(raw: Iterable[Mapping] | None) -> tuple[Option, ...]:
    return tuple(Option(str(o["key"]), labels_of(o)) for o in raw or [] if o.get("key"))


def _attribute_columns(fields: Iterable[Mapping], calculated: frozenset[str]) -> list[Column]:
    return [
        Column(
            key=f"attributes.{f['key']}",
            label=labels_of(f),
            kind=_KINDS[f["type"]],
            options=_options(f.get("options")),
            read_only=bool(f.get("readonly")) or f["key"] in calculated,
            required=bool(f.get("required")),
            cost=f["type"] == "cost",
        )
        for f in fields
        if f.get("key") and f.get("type") in _KINDS and not f.get("hidden")
    ]


def _word(key: str, kind: str = "text", **extra: Any) -> Column:
    return Column(key=key, label=WORDS[key], kind=kind, **extra)


_DATES = tuple(_word(f"lifecycle.{phase}", "date") for phase in LIFECYCLE_PHASES)


def card_columns(ct: CardType, calculated: frozenset[str] = frozenset()) -> list[Column]:
    columns = [
        Column(CARD_SHEET + ct.key, WORDS["id"], read_only=True),
        _word("reference", read_only=True),
        _word("name", required=True),
        _word("name.ar"),
        _word("description"),
        _word("description.ar"),
        _word("alias"),
        _word("alias.ar"),
    ]
    if ct.subtypes:
        columns.append(_word("subtype", "single", options=_options(ct.subtypes)))
    if ct.has_hierarchy:
        columns.append(_word("parent", "card"))
    if ct.has_successors:
        columns.append(_word("successor", "card"))
    columns += _DATES
    if ct.key != DATA_MODEL:  # its state is the designer model's
        states = tuple(Option(k, _STATE_LABELS[k]) for k in ARCHITECTURE_STATES)
        columns.append(_word("architecture_state", "single", options=states))
    changes = tuple(Option(k, _CHANGE_LABELS[k]) for k in CHANGE_TYPES)
    columns.append(_word("change_type", "single", options=changes))
    for section in ct.fields_schema or []:
        columns += _attribute_columns(section.get("fields") or [], calculated)
    columns.append(_word("version", read_only=True))
    return columns


@dataclass
class RelationshipType:
    key: str
    source_type: str
    target_type: str
    #: "Application | Uses | Server", unique within a workspace.
    text: Labels
    #: Whether a relationship of this type has lifecycle dates.
    dated: bool
    columns: dict[str, Column]


def relationship_types(
    rows: Iterable[RelationType], types: Mapping[str, Labels]
) -> dict[str, RelationshipType]:
    out: dict[str, RelationshipType] = {}
    taken: set[str] = set()
    for rt in rows:
        verb = labels_of(rt)
        source, target = types[rt.source_type_key], types[rt.target_type_key]
        text = {lang: f"{source[lang]} | {verb[lang]} | {target[lang]}" for lang in LANGUAGES}
        if taken & {t.casefold() for t in text.values()}:
            text = {lang: f"{t} ({rt.key})" for lang, t in text.items()}
        taken |= {t.casefold() for t in text.values()}
        columns = _attribute_columns(rt.attributes_schema or [], frozenset())
        out[rt.key] = RelationshipType(
            rt.key,
            rt.source_type_key,
            rt.target_type_key,
            text,
            rt.lifecycle_enabled,
            {c.key: c for c in columns},
        )
    return out


def relationship_columns(types: Iterable[RelationshipType]) -> list[Column]:
    """One column per attribute key; each type reads it by its own definition."""
    attributes: dict[str, Column] = {}
    for rt in types:
        for key, column in rt.columns.items():
            known = attributes.setdefault(key, column)
            # The drop-down offers what any of the types allows.
            held = {o.key for o in known.options}
            more = tuple(o for o in column.options if o.key not in held)
            if more:
                attributes[key] = replace(known, options=known.options + more)
    return [
        Column(RELATIONSHIPS, WORDS["relation_id"], read_only=True),
        _word("type", "relationship", required=True),
        _word("source", "card", required=True),
        _word("target", "card", required=True),
        _word("description"),
        *_DATES,
        *sorted(attributes.values(), key=lambda c: c.label["en"]),
        _word("version", read_only=True),
    ]


# ---------------------------------------------------------------------------
# Cells
# ---------------------------------------------------------------------------


def clean_text(value: str) -> str:
    """Text as it comes back from Excel: no control characters, ``\\n`` lines."""
    text = value.replace("\r\n", "\n").replace("\r", "\n")
    return str(ILLEGAL_CHARACTERS_RE.sub("", text))


def _option_text(column: Column, key: Any, lang: str) -> str:
    """An option's label, or its key when the label would be read as another."""
    option = next((o for o in column.options if o.key == key), None)
    if option is None:
        return str(key)
    text: str = option.label[lang]
    alike = [o for o in column.options if text.casefold() in _spellings(o)]
    clear = len(alike) == 1 and not (column.kind == "multi" and ";" in text)
    return text if clear else option.key


def _spellings(option: Option) -> set[str]:
    return {option.key.casefold(), *(v.strip().casefold() for v in option.label.values())}


def to_cell(column: Column, value: Any, lang: str) -> Any:
    """What the workbook shows for a stored value; ``None`` for an empty one."""
    if value is None or value == "" or value == []:
        return None
    if column.kind == "date":
        parsed = parse_lifecycle_date(value) if isinstance(value, str) else None
        return parsed or clean_text(str(value))
    if column.kind == "boolean" and isinstance(value, bool):
        return YES_NO[value][lang]
    if column.kind == "number" and isinstance(value, (int, float)) and not isinstance(value, bool):
        # Excel keeps 15 digits; a longer number is written out as text.
        return value if math.isfinite(value) and abs(value) < 1e15 else str(value)
    if column.kind == "single":
        return clean_text(_option_text(column, value, lang))
    if column.kind == "multi" and isinstance(value, list):
        return clean_text("; ".join(_option_text(column, v, lang) for v in value))
    text = clean_text(str(value))
    return text if len(text) <= MAX_CELL else TOO_LONG


def normalized(raw: Any) -> Any:
    """A cell as read: empty as ``None``, a midnight timestamp as its date."""
    if isinstance(raw, datetime):
        return raw.date() if raw.time() == datetime.min.time() else raw
    if isinstance(raw, str):
        text = clean_text(raw)
        return text if text.strip() else None
    return raw


def same_cell(raw: Any, column: Column, stored: Any) -> bool:
    """Whether a cell still holds exactly what an export writes for ``stored``."""
    for lang in LANGUAGES:
        shown = to_cell(column, stored, lang)
        if isinstance(raw, bool) != isinstance(shown, bool):
            continue
        if raw == shown or (
            isinstance(raw, str) and isinstance(shown, str) and raw.strip() == shown.strip()
        ):
            return True
    return False


def allowed_text(column: Column, limit: int = 15) -> Labels:
    """The values a cell of this column may hold, as they are written in it."""
    names = {
        lang: [_option_text(column, o.key, lang) for o in column.options] for lang in LANGUAGES
    }
    return {
        lang: "; ".join(shown[:limit]) + ("; …" if len(shown) > limit else "")
        for lang, shown in names.items()
    }


def _option_key(column: Column, text: str) -> str:
    wanted = text.strip().casefold()
    exact = [o.key for o in column.options if o.key.casefold() == wanted]
    found = exact or [o.key for o in column.options if wanted in _spellings(o)]
    if len(found) != 1:
        raise CellError(
            "option_unknown" if not found else "option_ambiguous",
            value=text.strip(),
            allowed=allowed_text(column),
        )
    return found[0]


def _number(raw: Any) -> int | float:
    if isinstance(raw, str) and is_numeric_text(raw.strip()):
        raw = float(raw) if re.search(r"[.eE]", raw) else int(raw)
    if isinstance(raw, bool) or not isinstance(raw, (int, float)) or not math.isfinite(raw):
        raise CellError("not_a_number", value=str(raw))
    return int(raw) if isinstance(raw, float) and raw.is_integer() else raw


def from_cell(column: Column, raw: Any) -> Any:
    """The value to store for a filled cell. Raises :class:`CellError`."""
    if isinstance(raw, str) and raw in ERROR_CODES:
        raise CellError("excel_error", value=raw)
    if column.kind == "number":
        return _number(raw)
    if column.kind == "date":
        if isinstance(raw, (date, datetime)):
            return raw.strftime("%Y-%m-%d")
        text = str(raw).strip()
        parsed = parse_lifecycle_date(text) if re.fullmatch(r"\d{4}-\d{2}-\d{2}", text) else None
        if parsed is None:
            raise CellError("not_a_date", value=text)
        return parsed.isoformat()
    if column.kind == "boolean":
        text = str(raw).strip().casefold()
        if text not in _TRUE | _FALSE:
            raise CellError("not_yes_no", value=str(raw))
        return text in _TRUE
    if isinstance(raw, float) and raw.is_integer():
        raw = int(raw)
    text = str(raw).strip()
    if column.kind == "single":
        return _option_key(column, text)
    if column.kind == "multi":
        return list(dict.fromkeys(_option_key(column, t) for t in text.split(";") if t.strip()))
    limit = _MAX_LENGTH.get(column.key)
    if limit is not None and len(text) > limit:
        raise CellError("text_too_long", limit=limit)
    return text


# ---------------------------------------------------------------------------
# Sheets
# ---------------------------------------------------------------------------


@dataclass
class Layout:
    """The workbook's structure for one reader."""

    #: Card type key → its names, in the metamodel's order.
    types: dict[str, Labels] = field(default_factory=dict)
    cards: dict[str, list[Column]] = field(default_factory=dict)
    relationship_types: dict[str, RelationshipType] = field(default_factory=dict)

    def find_relationship_type(self, text: str) -> RelationshipType | None:
        wanted = " ".join(text.split()).casefold()
        for rt in self.relationship_types.values():
            names = {rt.key, *rt.text.values()}
            if any(" ".join(n.split()).casefold() == wanted for n in names):
                return rt
        return None


def sheet_titles(names: Iterable[tuple[str, str]]) -> dict[str, str]:
    """``{key: title}``: at most 31 characters, no reserved ones, all different."""
    titles: dict[str, str] = {}
    taken: set[str] = set()
    for key, name in names:
        base = re.sub(r"[\[\]:*?/\\]", "-", name).strip("' ")[:31] or key[:31]
        title, n = base, 2
        while title.casefold() in taken:
            suffix = f" {n}"
            title, n = base[: 31 - len(suffix)] + suffix, n + 1
        taken.add(title.casefold())
        titles[key] = title
    return titles


def as_uuid(text: Any) -> uuid.UUID | None:
    try:
        return uuid.UUID(str(text).strip())
    except ValueError:
        return None
