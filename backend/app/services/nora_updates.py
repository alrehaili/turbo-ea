"""Two reviewed updates for a database on the frozen NORA metamodel (GD-37).

No seeder or migration touches that metamodel, so a better card layout reaches it
only when an administrator previews and applies it here. What an update says is
data (``app/metamodel/nora/updates.json``); this module compares it with the card
types as they are now:

* ``layout`` — where each field stands on the card, its section and its label;
* ``weights`` — the infrastructure fields whose weight was their list position.

Nothing here adds or removes a field, an option, a card or a value. A field the
file does not know keeps its place and is named in the preview, and a label or a
weight an administrator changed is left alone.
"""

from __future__ import annotations

import copy
import hashlib
import json
from dataclasses import dataclass, field, replace
from functools import lru_cache
from pathlib import Path
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.app_settings import AppSettings
from app.models.card import Card
from app.models.card_type import CardType
from app.services.data_quality import load_scoring_contexts, load_scoring_facts, score_card
from app.services.hierarchy import HIERARCHY_LEVEL_KEY
from app.services.section_layout import carry_section_config

PROFILE = "nora"
LAYOUT, WEIGHTS = "layout", "weights"
UPDATES = (LAYOUT, WEIGHTS)
#: ``general_settings`` key: ``{update: version applied}``.
APPLIED = "noraUpdates"
_FILE = Path(__file__).resolve().parent.parent / "metamodel" / PROFILE / "updates.json"


@lru_cache(maxsize=1)
def definition() -> dict[str, Any]:
    data: dict[str, Any] = json.loads(_FILE.read_text(encoding="utf-8"))
    return data


@dataclass
class TypeChange:
    """What an update does to one card type, and the columns it writes."""

    key: str
    label: str
    is_hidden: bool
    fields_schema: list[dict]
    section_config: dict | None
    sections: list[str] = field(default_factory=list)
    moved: list[dict] = field(default_factory=list)
    renamed: list[dict] = field(default_factory=list)
    hidden_fields: list[str] = field(default_factory=list)
    weights: list[dict] = field(default_factory=list)
    #: Fields the update does not know: they stay as the administrator made them.
    local_fields: list[str] = field(default_factory=list)
    #: Duplicates left on the card because some cards hold their value only there.
    kept_visible: list[str] = field(default_factory=list)
    scores: dict[str, Any] | None = None

    @property
    def changes(self) -> bool:
        return bool(
            self.sections or self.moved or self.renamed or self.hidden_fields or self.weights
        )

    def as_dict(self) -> dict[str, Any]:
        return {
            k: getattr(self, k)
            for k in (
                "key",
                "label",
                "is_hidden",
                "sections",
                "moved",
                "renamed",
                "hidden_fields",
                "weights",
                "local_fields",
                "kept_visible",
                "scores",
            )
        }


def _sections(schema: Any) -> list[dict]:
    return [s for s in (schema or []) if isinstance(s, dict)]


def _fields(section: dict) -> list[dict]:
    return [f for f in section.get("fields") or [] if isinstance(f, dict)]


def _where(schema: Any) -> dict[str, tuple[str, dict]]:
    return {
        f["key"]: (str(s.get("section")), f)
        for s in _sections(schema)
        for f in _fields(s)
        if f.get("key")
    }


def arrange(schema: Any, wanted: list[list], spec: dict[str, Any]) -> tuple[list[dict], list[str]]:
    """``schema`` in the ``wanted`` sections, and the keys the layout does not know.

    ``wanted`` is ``[[section, [field key, ...]], ...]``; a key that starts with
    ``~`` stands under the reference-model sub-heading of its section.
    """
    now = _where(schema)
    current = {s.get("section"): s for s in _sections(schema)}
    group = spec["group"]
    known = {k.lstrip("~") for _, keys in wanted for k in keys} | {HIERARCHY_LEVEL_KEY}
    out: list[dict] = []
    for i, (name, keys) in enumerate(wanted):
        fields = []
        grouped = False
        for key in keys:
            if key.lstrip("~") not in now:
                continue
            moved = copy.deepcopy(now[key.lstrip("~")][1])
            if key.startswith("~"):
                moved["group"] = group["name"]
                grouped = True
            elif moved.get("group") == group["name"]:
                del moved["group"]
            fields.append(moved)
        if i == 0 and HIERARCHY_LEVEL_KEY in now:
            fields.append(copy.deepcopy(now[HIERARCHY_LEVEL_KEY][1]))
        have = current.get(name)
        fields += [copy.deepcopy(f) for f in _fields(have or {}) if f.get("key") not in known]
        if not fields:
            continue
        section = {k: copy.deepcopy(v) for k, v in (have or {}).items() if k != "fields"}
        section["section"] = name
        if not have:
            section["translations"] = {"ar": spec["sections"][name]}
        if grouped:
            section["groupTranslations"] = {
                **(section.get("groupTranslations") or {}),
                group["name"]: {"ar": group["ar"]},
            }
        out.append({**section, "fields": fields})
    placed = {s["section"] for s in out}
    for section in _sections(schema):
        if section.get("section") in placed:
            continue
        left = [copy.deepcopy(f) for f in _fields(section) if f.get("key") not in known]
        # A section that was empty before, or that an administrator filled.
        if left or not _fields(section):
            out.append({**copy.deepcopy(section), "fields": left})
    local = [k for k in now if k not in known]
    return out, local


def _relabel(schema: list[dict], labels: list[dict]) -> list[dict]:
    """Correct the labels nobody changed since they were shipped; what changed."""
    by_key = {x["field"]: x for x in labels}
    renamed = []
    for f in (f for s in schema for f in _fields(s)):
        new = by_key.get(f.get("key", ""))
        if new is None or f.get("label") != new["from"]:
            continue
        f["label"] = new["label"]
        f["translations"] = {**(f.get("translations") or {}), "ar": new["ar"]}
        renamed.append({"old": new["from"], "new": new["label"]})
    return renamed


def layout_change(ct: CardType, *, hide: dict[str, bool]) -> TypeChange | None:
    """The layout update for ``ct``. ``hide`` says of each duplicate field of the
    type whether hiding it would keep every value in sight."""
    spec = definition()[LAYOUT]
    wanted = spec["types"].get(ct.key)
    if wanted is None:
        return None
    schema, local = arrange(ct.fields_schema, wanted, spec)
    renamed = _relabel(schema, spec["labels"])
    before, after = _where(ct.fields_schema), _where(schema)
    hidden, kept = [], []
    for key, safe in hide.items():
        if key not in after or after[key][1].get("hidden"):
            continue
        name = str(after[key][1].get("label") or key)
        if safe:
            after[key][1]["hidden"] = True
            hidden.append(name)
        else:
            kept.append(name)

    def order(s: Any) -> list[tuple[str, list[str]]]:
        return [(str(x.get("section")), [str(f.get("key")) for f in _fields(x)]) for x in s]

    names = [name for name, _ in order(schema)]
    return TypeChange(
        ct.key,
        ct.label,
        bool(ct.is_hidden),
        schema,
        carry_section_config(ct.section_config, ct.fields_schema, schema)
        if ct.section_config
        else ct.section_config,
        sections=names if order(_sections(ct.fields_schema)) != order(schema) else [],
        moved=[
            {"field": f.get("label") or key, "from": before[key][0], "to": section}
            for key, (section, f) in after.items()
            if before[key][0] != section and key != HIERARCHY_LEVEL_KEY
        ],
        renamed=renamed,
        hidden_fields=hidden,
        local_fields=[str(before[k][1].get("label") or k) for k in local],
        kept_visible=kept,
    )


def weight_change(ct: CardType) -> TypeChange | None:
    """The weight update for ``ct``: only weights still at their list position."""
    spec = definition()[WEIGHTS]
    shipped = spec["types"].get(ct.key)
    if shipped is None:
        return None
    schema = copy.deepcopy(ct.fields_schema or [])
    changed = []
    for key, (_, f) in _where(schema).items():
        if key in shipped and f.get("weight") == shipped[key]:
            changed.append(
                {"field": f.get("label") or key, "old": f["weight"], "new": spec["weight"]}
            )
            f["weight"] = spec["weight"]
    return TypeChange(
        ct.key, ct.label, bool(ct.is_hidden), schema, ct.section_config, weights=changed
    )


async def _hideable(db: AsyncSession, type_key: str) -> dict[str, bool]:
    """Each duplicate field of the type: whether no card holds a value in it that
    the field it repeats does not."""
    out = {}
    for rule in definition()[LAYOUT]["hide"]:
        if rule["type"] != type_key:
            continue
        mine, same = Card.attributes[rule["field"]], Card.attributes[rule["same_as"]]
        only_here = await db.scalar(
            select(func.count(Card.id)).where(
                Card.type == type_key,
                mine.astext.isnot(None),
                mine.astext.is_distinct_from(same.astext),
            )
        )
        out[rule["field"]] = not only_here
    return out


async def _compare_scores(db: AsyncSession, changes: list[TypeChange]) -> None:
    """The scores of the active cards with the weights before and after."""
    contexts = await load_scoring_contexts(db, [c.key for c in changes])
    for change in changes:
        ctx = contexts[change.key]
        found = await db.execute(
            select(Card).where(Card.type == change.key, Card.status == "ACTIVE")
        )
        cards = list(found.scalars())
        facts = await load_scoring_facts(db, ctx, [c.id for c in cards])
        after = replace(ctx, fields_schema=change.fields_schema)
        pairs = [
            (score_card(c, ctx, facts[c.id]), score_card(c, after, facts[c.id])) for c in cards
        ]
        change.scores = {
            "cards": len(pairs),
            "before": round(sum(b for b, _ in pairs) / len(pairs), 1) if pairs else None,
            "after": round(sum(a for _, a in pairs) / len(pairs), 1) if pairs else None,
            "up": sum(a > b for b, a in pairs),
            "down": sum(a < b for b, a in pairs),
        }


async def plan(
    db: AsyncSession, update: str, *, lock: bool = False
) -> list[tuple[CardType, TypeChange]]:
    """What ``update`` changes on this database now, type by type."""
    keys = list(definition()[update]["types"])
    query = select(CardType).where(CardType.key.in_(keys)).order_by(CardType.sort_order)
    types = (await db.execute(query.with_for_update() if lock else query)).scalars().all()
    out = []
    for ct in types:
        change = (
            layout_change(ct, hide=await _hideable(db, ct.key))
            if update == LAYOUT
            else weight_change(ct)
        )
        if change is not None and change.changes:
            out.append((ct, change))
    if update == WEIGHTS:
        await _compare_scores(db, [c for _, c in out])
    return out


def digest(update: str, planned: list[tuple[CardType, TypeChange]]) -> str:
    """Names the exact result a preview showed. The scores are left out: a card
    edited since does not change what the update does."""
    content = [
        [c.key, c.fields_schema, c.section_config, c.kept_visible, c.local_fields]
        for _, c in planned
    ]
    text = json.dumps([update, content], sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(text.encode()).hexdigest()


def applied_version(general: dict[str, Any] | None, update: str) -> int:
    held = (general or {}).get(APPLIED)
    value = held.get(update) if isinstance(held, dict) else None
    return value if isinstance(value, int) else 0


async def general_settings(db: AsyncSession) -> dict[str, Any]:
    rows = await db.execute(select(AppSettings.general_settings).where(AppSettings.id == "default"))
    return rows.scalar_one_or_none() or {}


async def preview(db: AsyncSession, update: str) -> dict[str, Any]:
    version = definition()[update]["version"]
    pending = applied_version(await general_settings(db), update) < version
    planned = await plan(db, update) if pending else []
    return {
        "update": update,
        "version": version,
        "pending": pending,
        "digest": digest(update, planned) if pending else None,
        "types": [c.as_dict() for _, c in planned],
    }


async def mark_applied(db: AsyncSession, update: str) -> None:
    """Record the update under its own key; the caller holds the settings row."""
    row = (await db.execute(select(AppSettings).where(AppSettings.id == "default"))).scalar_one()
    general = dict(row.general_settings or {})
    general[APPLIED] = {**(general.get(APPLIED) or {}), update: definition()[update]["version"]}
    row.general_settings = general
