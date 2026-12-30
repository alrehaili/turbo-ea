"""Build every GovOrg metamodel file from the FC06 baseline and the approved decisions.

    python scripts/govorg/build.py            write the files
    python scripts/govorg/build.py --check    exit 1 when a file differs from a rebuild

Inputs: the FC06 specification (never changed), ``amendments.py``, the ``*.txt``
vocabularies, ``semantics.json`` and ``legacy_keys.json``.
Outputs: ``dev/govorg-metamodel/`` (amended specification, mapping files, counts) and
``backend/app/metamodel/govorg/`` (the definitions the backend loads).

The release version is ``VERSION``. A change of content needs a new version:
``releases.json`` records the hash of every version and the build refuses to
change the hash of one already recorded unless ``--rehash`` is given, which is
only for a version that was never shipped.
"""

from __future__ import annotations

import collections
import copy
import csv
import hashlib
import io
import json
import re
import sys
from collections.abc import Iterator
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(HERE))

import amendments as am  # noqa: E402

VERSION = "1.10.0"
SPEC_VERSION = "FC06.1"
HELD_IN = {
    "Native hierarchy": "hierarchy",
    "Native succeeds / replacement": "successor",
    "Model workspace / inventory reference": "data_model",
    "Model designer link": "data_model",
}
BASELINE = ROOT / "docs" / "GovOrg-EA-Metamodel-FC06-Implementation-Specification.json"
DEV = ROOT / "dev" / "govorg-metamodel"
OUT = ROOT / "backend" / "app" / "metamodel" / "govorg"

STORED = {
    "core_field",
    "on_demand_field",
    "source_snapshot_optional",
    "controlled_source_reference",
}
IMPACT = {
    "None": "none",
    "Source to target": "source_to_target",
    "Target to source": "target_to_source",
}
REQUIRED = "Required before authoritative approval"


def vocabulary(name: str) -> dict[str, str]:
    out: dict[str, str] = {}
    for line in (HERE / name).read_text(encoding="utf-8").splitlines():
        if line.strip() and not line.startswith("#"):
            en, _, ar = line.partition(" = ")
            out[en.strip()] = (ar or en).strip()
    return out


def table(name: str) -> list[list[str]]:
    lines = (HERE / name).read_text(encoding="utf-8").splitlines()
    return [
        [c.strip() for c in line.split(" | ")]
        for line in lines
        if line.strip() and not line.startswith("#")
    ]


def layout() -> tuple[
    dict[str, list[tuple[str, list[str]]]], set[tuple[str, str]], dict[str, dict[str, str]]
]:
    """``layout.txt``: block key -> its sections in order, each with its field keys; the
    (block, section) pairs that open besides the first section; and block key -> the
    earlier name of a renamed section -> its name now."""
    out: dict[str, list[tuple[str, list[str]]]] = {}
    opened: set[tuple[str, str]] = set()
    renamed: dict[str, dict[str, str]] = {}
    for line in (HERE / "layout.txt").read_text(encoding="utf-8").splitlines():
        if line.startswith("["):
            block = line.strip("[] ")
            current = out.setdefault(block, [])
        elif line.strip() and not line.startswith("#"):
            name, _, keys = line.partition(" = ")
            name, _, earlier = name.partition(" (was ")
            opens = name.startswith("* ")
            name = name.removeprefix("* ").strip()
            if opens:
                opened.add((block, name))
            if earlier:
                renamed.setdefault(block, {})[earlier.strip(" )")] = name
            current.append((name, keys.split()))
    return out, opened, renamed


def camel(text: str) -> str:
    parts = re.sub(r"[^A-Za-z0-9 ]", " ", text).split()
    return parts[0].lower() + "".join(p[:1].upper() + p[1:] for p in parts[1:])


def option_key(label: str) -> str:
    head = re.match(r"^(\d) – ", label)
    return head.group(1) if head else camel(label.replace("+", " plus "))


def split_values(raw: str | None) -> list[str]:
    text = re.sub(r"\([^()]*;[^()]*\)", "", raw or "")
    return [v.strip() for v in text.split(";") if v.strip()]


def _rules(node: Any) -> Iterator[dict]:
    """Every ``{id, specification}`` rule anywhere in the specification."""
    if isinstance(node, dict):
        if isinstance(node.get("id"), str) and isinstance(node.get("specification"), str):
            yield node
        for value in node.values():
            yield from _rules(value)
    elif isinstance(node, list):
        for value in node:
            yield from _rules(value)


class Build:
    def __init__(self) -> None:
        raw = BASELINE.read_bytes().replace(b"\r\n", b"\n")
        self.baseline_sha = hashlib.sha256(raw).hexdigest()
        self.base = json.loads(raw)
        self.spec = copy.deepcopy(self.base)
        self.meta = self.spec["metamodel"]
        self.legacy = json.loads((HERE / "legacy_keys.json").read_text(encoding="utf-8"))
        self.semantics = json.loads((HERE / "semantics.json").read_text(encoding="utf-8"))
        self.ar_blocks = vocabulary("arabic_blocks.txt")
        self.layout, self.opened, self.renamed = layout()
        self.help = {k: (en, ar) for k, en, ar in table("field_help.txt")}
        self.ar_verbs = vocabulary("arabic_verbs.txt")
        self.ar_options = vocabulary("arabic_options.txt")
        self.ar_fields = vocabulary("arabic_fields.txt")
        self.verbs = {v[0]: v[1:] for v in table("verb_rules.txt")}
        self.cycles = {v[0]: v[1:] for v in table("cycle_rules.txt")}
        self.purposes = {
            group.strip(): purpose
            for purpose, groups in table("purposes.txt")
            for group in groups.split(",")
        }
        self.descriptions = {v[0]: v[1:] for v in table("block_descriptions.txt")}
        self.missing_arabic: set[str] = set()
        self.keys = {}
        self.names = {}
        for b in self.meta["building_blocks"]:
            d = b["definition"]
            self.keys[b["id"]] = am.NEW_KEYS.get(b["id"], d["Current card key / NEW"])
            self.names[b["id"]] = d["Target building block"]
        self.field_key: dict[str, str] = {}
        self.enforced: dict[str, str] = {}

    def ar(self, vocab: dict[str, str], text: str) -> str:
        if text not in vocab:
            self.missing_arabic.add(text)
            return ""
        return vocab[text]

    # ── Specification ──────────────────────────────────────────────────
    @staticmethod
    def validation(new: dict) -> str:
        limits = new.get("number")
        if limits is None:
            return "Controlled list"
        kind = "Whole number" if limits.get("integer") else "Number"
        return f"{kind}, {limits['min']} or more"

    def amend_attributes(self) -> None:
        added = []
        for new in am.NEW_ATTRIBUTES:
            added.append(
                {
                    "id": new["id"],
                    "definition": {
                        "Attribute ID": new["id"],
                        "Block ID": new["block"],
                        "Building block": self.names[new["block"]],
                        "English name": new["name"],
                        "Arabic name": self.ar(self.ar_fields, new["name"]),
                        "Description and purpose": new["purpose"],
                        "Data type": new["type"],
                        "Requirement level": "Optional",
                        "Allowed values / reference targets": new.get("values"),
                        "Origin": "GovOrg amendment",
                        "Validation rule": self.validation(new),
                        "Exact current field key (if matched)": new.get("key"),
                    },
                    "disposition": "on_demand_field",
                    "reason": f"Added by {new['decision']}.",
                    "dga_source_mapped": False,
                    "amendment": {"decision": new["decision"], "change": "added"},
                }
            )
        self.meta["attributes"] += added
        for a in self.meta["attributes"]:
            d, aid = a["definition"], a["id"]
            block, name = d["Block ID"], d["English name"]
            change: dict = {}
            if aid in am.ATTRIBUTES:
                disposition, decision, storage, note = am.ATTRIBUTES[aid]
                change = {"decision": decision, "storage": storage, "note": note}
                change["disposition_before"] = a["disposition"]
                a["disposition"] = disposition
            elif a["disposition"] in STORED and name in am.PRODUCT_FACTS:
                rel = am.PRODUCT_FACT_BLOCKS.get(block)
                if name == "Manufacturer / Publisher":
                    rel = rel or am.PRODUCT_FACT_BLOCKS_LICENSE.get(block)
                if rel:
                    fact = am.PRODUCT_FACTS[name]
                    change = {
                        "decision": "GD-11",
                        "storage": f"projection of {fact} through {rel}",
                        "note": "Read from the linked Technology Product.",
                        "disposition_before": a["disposition"],
                    }
                    a["disposition"] = am.PROJECTION
            elif name in ("Name", "Description") and d["Data type"] == "Bilingual text":
                change = {
                    "decision": "GD-50",
                    "note": "One value in any language. The interface language does not change it.",
                    "type_before": d["Data type"],
                    "purpose_before": d["Description and purpose"],
                    "rule_before": d["Validation rule"],
                }
                d["Data type"] = "Text"
                d["Description and purpose"] = d["Description and purpose"].replace(
                    "Preferred Arabic and English name", "Preferred name"
                )
                d["Validation rule"] = "One value in any language; no second value per language."
            elif name == "Lifecycle Status":
                change = {"decision": "GD-01", "storage": "cards.lifecycle"}
                change["note"] = (
                    "Cancelled and Suspended are kept in Exceptional Status."
                    if block == "BA-02"
                    else "An element cancelled before use is archived with a comment."
                )
            elif name == "Code" and a["disposition"] == am.NATIVE:
                change = {
                    "decision": "GD-04",
                    "storage": "cards.attributes.officialCode",
                    "note": "The native reference is generated by the system.",
                }
            if aid in am.VALUES:
                values, decision = am.VALUES[aid]
                if values != d["Allowed values / reference targets"]:
                    change.setdefault("decision", decision)
                    change["values_before"] = d["Allowed values / reference targets"]
                    d["Allowed values / reference targets"] = values
            if "proposed_override" in a and "decision" not in change:
                change = {"decision": "Override", "note": a["proposed_override"]["rule"]}
            if change:
                a["amendment"] = {**a.get("amendment", {}), **change}

    def amend_relationships(self) -> None:
        for rid, src, verb, dst, inverse, limit, impact, decision, why in am.NEW_RELATIONSHIPS:
            self.meta["relationships"].append(
                {
                    "id": rid,
                    "definition": {
                        "Relationship ID": rid,
                        "Source ID": src,
                        "Source": self.names[src],
                        "Forward label": verb,
                        "Target ID": dst,
                        "Target": self.names[dst],
                        "Inverse label": inverse,
                        "Sources per target": limit,
                        "Targets per source": "0..*",
                        "Approval minimum / validation": "Optional direct relationship when evidenced.",
                        "Persistence method": "Canonical inventory relation",
                        "Impact direction": impact,
                        "Impact interpretation": why,
                        "DGA source rows": None,
                        "Basis / usefulness": why,
                        "Design status": "GovOrg amendment",
                    },
                    "disposition": "enabled_canonical",
                    "reason": why,
                    "dga_source_mapped": False,
                    "fc05_consumers": [],
                    "amendment": {"decision": decision, "change": "added"},
                }
            )
        by_id = {r["id"]: r["definition"] for r in self.meta["relationships"]}
        for ra in self.meta["relationship_attributes"]:
            if ra["Attribute"] in am.REPLACED_RELATIONSHIP_ATTRIBUTES:
                storage, decision = am.REPLACED_RELATIONSHIP_ATTRIBUTES[ra["Attribute"]]
                ra["amendment"] = {"decision": decision, "storage": storage, "change": "replaced"}
            elif ra["Attribute"] in am.MONEY_RELATIONSHIP_ATTRIBUTES:
                ra["Type"] = "Currency"
                ra["amendment"] = {
                    "decision": am.MONEY_RELATIONSHIP_ATTRIBUTES[ra["Attribute"]],
                    "change": "changed",
                }
        for rid, note in am.DIRECT_IMPLEMENTATION.items():
            by_id[rid]["Implementation note"] = f"GD-28: {note}"
        for rule in _rules(self.spec):
            if rule["id"] in am.DIRECT_IMPLEMENTATION_RULES:
                old, new = am.DIRECT_IMPLEMENTATION_RULES[rule["id"]]
                if old not in rule["specification"]:
                    raise SystemExit(f"{rule['id']}: text to amend not found")
                rule["specification"] = rule["specification"].replace(old, new)
        tool = next(a for a in self.meta["attributes"] if a["id"] == "TA-08-A005")
        functions = tool["definition"]["Allowed values / reference targets"]
        for ra in self.meta["relationship_attributes"]:
            if ra["Attribute"] == "Management Function":
                ra["Allowed values / validation"] = functions
            elif ra["Attribute"] == "Technology Usage Role":
                ra["Allowed values / validation"] = am.TECHNOLOGY_USAGE_ROLES
        for targets, name, kind, values, need, decision in am.NEW_RELATIONSHIP_ATTRIBUTES:
            for rid in targets:
                self.meta["relationship_attributes"].append(
                    {
                        "Target ID": rid,
                        "Source": by_id[rid]["Source"],
                        "Relationship": by_id[rid]["Forward label"],
                        "Target": by_id[rid]["Target"],
                        "Attribute": name,
                        "Type": kind,
                        "Allowed values / validation": values,
                        "Requiredness": need,
                        "Basis": decision,
                        "amendment": {"decision": decision, "change": "added"},
                    }
                )

    # ── Definitions ────────────────────────────────────────────────────
    def options(
        self, type_key: str, field: str, labels: list[str], fixed: dict[str, str] | None = None
    ) -> list[dict]:
        known = self.legacy["options"].get(f"{type_key}.{field}", {})
        out = []
        for label in labels:
            old = known.get(label.lower(), {})
            key = (fixed or {}).get(label) or old.get("key") or option_key(label)
            opt = {"key": key, "label": label}
            if old.get("color"):
                opt["color"] = old["color"]
            opt["translations"] = {"ar": self.ar(self.ar_options, label)}
            out.append(opt)
        keys = [o["key"] for o in out]
        if len(set(keys)) != len(keys):
            raise SystemExit(f"duplicate option key in {type_key}.{field}: {keys}")
        return out

    def field_type(self, a: dict) -> str:
        d = a["definition"]
        kind, name = d["Data type"].lower(), d["English name"]
        if "multi select" in kind:
            return "multiple_select"
        if "single select" in kind:
            return "single_select"
        if kind == "date":
            return "date"
        if kind.startswith("currency"):
            return "cost"
        if kind.startswith(("integer", "decimal")):
            return "number"
        if kind == "url":
            return "url"
        long_text = (
            r"Statement|Scope|Justification|Steps|Rules|Requirements|Inputs|Outputs|Deliverables|"
            r"Objectives?$|Mandates|Qualifications|Information$|Gaps|Opportunities|Impact|Limits|"
            r"Problem|Outcome|Purpose|Boundaries|Feedback|Certifications|Structure|Trigger|Formula"
        )
        return "multiline_text" if re.search(long_text, name) else "text"

    def sections(self, type_key: str, fields: dict[str, dict]) -> list[tuple[str, list[dict]]]:
        """The fields of a block in its sections; every field in exactly one."""
        placed = self.layout.pop(type_key, [])
        keys = [k for _, names in placed for k in names]
        if sorted(keys) != sorted(fields):
            wrong = sorted(set(keys) ^ set(fields)) or "a field listed twice"
            raise SystemExit(f"layout.txt [{type_key}] does not match its fields: {wrong}")
        return [(name, [fields[k] for k in names]) for name, names in placed]

    def field(self, a: dict, used: set[str]) -> dict:
        d, aid = a["definition"], a["id"]
        type_key = self.keys[d["Block ID"]]
        if d["English name"] == "Code":
            key, kind = "officialCode", "text"
        else:
            key = d["Exact current field key (if matched)"] or camel(d["English name"])
            kind = self.field_type(a)
        if key in used:
            raise SystemExit(f"duplicate field key {type_key}.{key} ({aid})")
        used.add(key)
        self.field_key[aid] = key
        required = d["Requirement level"] == REQUIRED
        field: dict = {
            "key": key,
            "ref": aid,
            "label": "Official Code" if key == "officialCode" else d["English name"],
            "type": kind,
            "required": required,
            "weight": 1 if required or a["disposition"] == "core_field" else 0,
            "translations": {
                "ar": "الرمز الرسمي" if key == "officialCode" else d["Arabic name"].strip()
            },
        }
        if required:
            self.enforced[aid] = "required field"
        if kind in ("single_select", "multiple_select"):
            labels = split_values(d["Allowed values / reference targets"])
            field["options"] = self.options(type_key, key, labels, am.OPTION_KEYS.get(aid))
            if aid in am.OPEN_LISTS:
                field["open_options"] = True
        field |= am.NUMBER_LIMITS.get(aid, {})
        help_text = am.HELP.get(aid) or self.help.pop(f"{type_key}.{key}", None)
        if d["English name"] == "Automation Level":
            scale = self.semantics["automation_scale"].values()
            help_text = tuple(
                " ".join(
                    f"{s['label'] if r == 'rule' else self.ar_options[s['label']]}: {s[r]}"
                    for s in scale
                )
                for r in ("rule", "rule_ar")
            )
        elif d["English name"] == "Support End Date" and d["Block ID"] in {*am.PRODUCT_FACT_BLOCKS}:
            help_text = (am.SUPPORT_EXCEPTION_NOTE, am.SUPPORT_EXCEPTION_NOTE_AR)
        if help_text:
            field["help"] = help_text[0]
            field["helpTranslations"] = {"ar": help_text[1]}
        return field

    def rules(self, block: str) -> list[dict]:
        out = []

        def add(when: dict | None, ref: str, **need) -> None:
            rule = {"id": f"{block}-R{len(out) + 1:02d}", "ref": ref}
            if when:
                rule["when"] = when
            out.append({**rule, **need})

        for text, triggers, needed in am.CONDITIONS:
            if triggers[0].startswith(block):
                add(
                    {"any_filled": [self.field_key[t] for t in triggers]},
                    text,
                    require_fields=[self.field_key[n] for n in needed],
                )
                for n in needed:
                    self.enforced[n] = "conditional rule"
        by_block = [a for a in self.meta["attributes"] if a["definition"]["Block ID"] == block]
        costs = [
            self.field_key[a["id"]]
            for a in by_block
            if a["id"] in self.field_key and self.field_type(a) == "cost"
        ]
        basis = [a["id"] for a in by_block if a["definition"]["English name"] == "Cost Basis"]
        if basis and costs:
            add(
                {"any_filled": costs},
                "Any cost needs its basis",
                require_fields=[self.field_key[basis[0]]],
            )
            self.enforced[basis[0]] = "conditional rule"
        if block == "AA-01":
            for rid in am.CONDITIONAL_OWNERS:
                add(
                    {
                        "field": self.field_key["AA-01-A027"],
                        "not_equals": ["external"],
                    },
                    "An application the organization does not own needs no internal owner",
                    require_any_relation=[{"key": self.rel_key[rid], "side": "target"}],
                )
        if block == "AA-03":
            add(
                None,
                "A function has one parent, a module or an application",
                require_any_relation=[
                    {"key": self.rel_key[rid], "side": "target"}
                    for rid in am.EXCLUSIVE_GROUPS["application_function_parent"]
                ],
            )
        return out

    def relation_types(self) -> list[dict]:
        pairs = collections.defaultdict(list)
        for r in self.legacy["relations"]:
            pairs[(r["source"], r["target"], r["label"].lower())].append(r["key"])
        attrs = collections.defaultdict(list)
        for ra in self.meta["relationship_attributes"]:
            if ra.get("amendment", {}).get("change") != "replaced":
                attrs[ra["Target ID"]].append(ra)
        dated = {
            ra["Target ID"]
            for ra in self.meta["relationship_attributes"]
            if ra["Attribute"] == "Valid From"
        }
        group = {r: g for g, rs in am.EXCLUSIVE_GROUPS.items() for r in rs}
        place = {r: g for g, rs in am.PLACEMENT.items() for r in rs}
        self.rel_key: dict[str, str] = {}
        out = []
        for index, r in enumerate(self.meta["relationships"]):
            d, rid = r["definition"], r["id"]
            if r["disposition"] == "deferred_optional":
                continue
            src, dst = self.keys[d["Source ID"]], self.keys[d["Target ID"]]
            native = r["disposition"] == "native_projection"
            if native and d["Persistence method"] != "Native succeeds / replacement":
                continue
            verb, inverse = d["Forward label"], d["Inverse label"]
            if native:
                key = f"rel{src}Successor"
            else:
                found = pairs.get((src, dst, verb.lower()), [])
                key = found.pop(0) if found else "govorgRel" + rid[4:]
            if verb not in self.verbs:
                raise SystemExit(f"no rule for the verb {verb!r} ({rid})")
            self.rel_key[rid] = key
            schema = []
            for ra in attrs[rid]:
                kind = ra["Type"].lower()
                kind = (
                    "multiple_select"
                    if "multi" in kind
                    else "single_select"
                    if kind in ("enumeration", "single select")
                    else {"decimal": "number", "integer": "number", "currency": "cost"}.get(
                        kind, kind
                    )
                )
                if kind == "reference":
                    kind = "text"
                item: dict = {
                    "key": camel(ra["Attribute"]),
                    "label": ra["Attribute"],
                    "type": kind,
                    "required": ra["Requiredness"].startswith("Required")
                    and "applicable" not in ra["Requiredness"]
                    and "approval" not in ra["Requiredness"],
                    "translations": {"ar": self.ar(self.ar_fields, ra["Attribute"])},
                }
                if kind in ("single_select", "multiple_select"):
                    item["options"] = self.options(
                        key, item["key"], split_values(ra["Allowed values / validation"])
                    )
                schema.append(item)
            rule = self.verbs[verb]
            minimum = d["Approval minimum / validation"]
            mandatory = not native and am.is_mandatory_target(rid, minimum)
            out.append(
                {
                    "key": key,
                    "ref": rid,
                    "source_type_key": src,
                    "target_type_key": dst,
                    "label": verb,
                    "reverse_label": inverse,
                    "description": rule[1],
                    "cardinality": "n:m",
                    "max_sources_per_target": 1 if d["Sources per target"] == "0..1" else None,
                    "max_targets_per_source": None,
                    "exclusive_group": group.get(rid),
                    "cycle_policy": self.cycle(verb)[0],
                    "cycle_family": self.cycle(verb)[1] or None,
                    "target_mandatory": mandatory,
                    "lifecycle_enabled": rid in dated,
                    "impact_propagation": IMPACT[d["Impact direction"]],
                    "attributes_schema": schema,
                    "sort_order": index,
                    "translations": {
                        "label": {"en": verb, "ar": self.ar(self.ar_verbs, verb)},
                        "reverse_label": {"en": inverse, "ar": self.ar(self.ar_verbs, inverse)},
                        "description": {"en": rule[1], "ar": rule[2]},
                    },
                    "verb_group": rule[0],
                    "purpose": self.purpose(rule[0]),
                    "placement": place.get(rid),
                    "direct_only": minimum.startswith("Direct only when evidenced"),
                }
            )
        keys = [r["key"] for r in out]
        if len(set(keys)) != len(keys):
            raise SystemExit("duplicate relationship key")
        return out

    def purpose(self, verb_group: str) -> str:
        found = self.purposes.get(verb_group)
        if not found:
            raise SystemExit(f"no purpose for the verb group {verb_group!r}")
        return found

    def native(self, rels: list[dict]) -> list[dict]:
        """Relationships a built-in feature holds instead of a link of their own."""
        return [
            {
                "ref": r["id"],
                "source_type_key": self.keys[d["Source ID"]],
                "target_type_key": self.keys[d["Target ID"]],
                "held_in": HELD_IN[d["Persistence method"]],
                "label": d["Forward label"],
                "translations": {
                    "label": {
                        "en": d["Forward label"],
                        "ar": self.ar(self.ar_verbs, d["Forward label"]),
                    }
                },
            }
            for r in rels
            if r["disposition"] == "native_projection"
            for d in [r["definition"]]
        ]

    def card_types(self, relations: list[dict]) -> list[dict]:
        hierarchy = {
            r["definition"]["Source ID"]
            for r in self.meta["relationships"]
            if r["definition"]["Persistence method"] == "Native hierarchy"
        }
        lineage = {r["source_type_key"] for r in relations if r["key"].endswith("Successor")}
        self.mandatory = {r["ref"] for r in relations if r["target_mandatory"]}
        out = []
        for order, b in enumerate(self.meta["building_blocks"]):
            bid, name = b["id"], self.names[b["id"]]
            type_key = self.keys[bid]
            used: set[str] = set()
            fields: dict[str, dict] = {}
            builtins = []
            for a in self.meta["attributes"]:
                d = a["definition"]
                if d["Block ID"] != bid:
                    continue
                needed = d["Requirement level"] == REQUIRED
                if d["English name"] == "Name":
                    self.enforced[a["id"]] = "always required by the platform"
                elif d["English name"] == "Description":
                    if needed:
                        builtins.append("description")
                        self.enforced[a["id"]] = "required built-in"
                elif a.get("amendment", {}).get("storage") == "cards.lifecycle":
                    if needed:
                        builtins.append("lifecycle")
                        self.enforced[a["id"]] = "required built-in"
                if d["English name"] in ("Name", "Description"):
                    continue
                if a["disposition"] in STORED or (
                    d["English name"] == "Code" and a["disposition"] == am.NATIVE
                ):
                    field = self.field(a, used)
                    fields[field["key"]] = field
            sections = self.sections(type_key, fields)
            roles = [("responsible", "Responsible")]
            if bid in am.DIRECT_ACCOUNTABLE:
                roles.append(("accountable_owner", "Accountable Owner"))
            if bid in am.STEWARD:
                roles.append(("steward", "Steward"))
            if bid in am.TECHNICAL_MANAGER:
                roles.append(("technical_manager", "Technical Manager"))
            roles.append(("observer", "Observer"))
            icon, color, element = am.STYLE[bid]
            text, text_ar = self.descriptions[bid]
            config: dict = {
                s: {"defaultExpanded": i == 0 or (type_key, s) in self.opened}
                for i, (s, _) in enumerate(sections)
            }
            if builtins:
                config["__required"] = sorted(set(builtins))
            out.append(
                {
                    "key": type_key,
                    "ref": bid,
                    "label": name,
                    "description": text,
                    "icon": icon,
                    "color": color,
                    "category": am.CATEGORIES[b["definition"]["Architecture domain"]],
                    "has_hierarchy": bid in hierarchy,
                    "has_successors": type_key in lineage,
                    "archimate_element": element,
                    "approval_requires_fields": True,
                    "approval_rules": self.rules(bid),
                    "fields_schema": [
                        {
                            "section": s,
                            "translations": {"ar": self.ar(self.ar_blocks, s)},
                            "fields": f,
                        }
                        for s, f in sections
                    ],
                    # Read by an upgrade, so what the workspace set goes along.
                    **(
                        {"renamed_sections": self.renamed[type_key]}
                        if type_key in self.renamed
                        else {}
                    ),
                    "section_config": config,
                    "stakeholder_roles": [
                        {
                            "key": k,
                            "label": label,
                            "translations": {"label": {"ar": self.ar(self.ar_blocks, label)}},
                        }
                        for k, label in roles
                    ],
                    "sort_order": order,
                    "translations": {
                        "label": {"en": name, "ar": self.ar(self.ar_blocks, name)},
                        "description": {"en": text, "ar": text_ar},
                    },
                }
            )
        return out

    # ── Reports ────────────────────────────────────────────────────────
    def storage(self, a: dict) -> str:
        name, fixed = a["definition"]["English name"], a.get("amendment", {}).get("storage")
        if name in ("Name", "Description"):
            return f"cards.{name.lower()}"
        if fixed:
            return fixed
        if a["id"] in self.field_key:
            return "cards.attributes." + self.field_key[a["id"]]
        return {
            "canonical_relationship_projection": "projection of its relationship",
            "relationship_or_reference_mapping": "relationship or reference; no field",
            "deferred_extension": "not created (deferred)",
            "derived_read_only": "calculated; no field until its calculation exists",
            "native_inherited_override": "cards.lifecycle, parent's when empty",
        }[a["disposition"]]

    def approval(self, a: dict) -> str:
        """How the FC06 requirement level is enforced, for every required row."""
        d, aid = a["definition"], a["id"]
        if d["Requirement level"] not in (REQUIRED, "Conditional"):
            return ""
        if aid in self.enforced:
            return self.enforced[aid]
        if aid in am.UNCHECKED_CONDITIONS:
            return "not checked: " + am.UNCHECKED_CONDITIONS[aid]
        owners = {
            "ST-05-A005": "REL-005",
            "ST-06-A006": "REL-006",
            "BA-01-A005": "REL-043",
            "BA-04-A004": "REL-045",
            "BA-06-A004": "REL-047",
            "DA-01-A013": "REL-138",
            "DA-01-A014": "REL-049",
            "DA-05-A005": "REL-117",
        }
        if owners.get(aid) in self.mandatory:
            return f"mandatory relationship {owners[aid]}"
        if aid in ("AA-01-A019", "AA-01-A020"):
            return "conditional rule: unless Ownership Scope is External"
        return "UNRESOLVED"

    def run(self) -> dict[Path, str]:
        self.amend_attributes()
        self.amend_relationships()
        relations = self.relation_types()
        types = self.card_types(relations)
        if self.layout or self.help:
            raise SystemExit(f"nothing to place these on: {sorted([*self.layout, *self.help])}")
        attributes, rels = self.meta["attributes"], self.meta["relationships"]
        for a in attributes:
            a["implementation"] = {
                "storage": self.storage(a),
                "approval_check": self.approval(a) or None,
            }
        unresolved = [
            f"{a['id']} {a['definition']['English name']} [{a['disposition']}]"
            for a in attributes
            if a["implementation"]["approval_check"] == "UNRESOLVED"
        ]
        if unresolved:
            raise SystemExit("required but not enforced:\n  " + "\n  ".join(unresolved))
        if self.missing_arabic:
            raise SystemExit("no Arabic for:\n  " + "\n  ".join(sorted(self.missing_arabic)))
        by_ref = {r["ref"]: r for r in relations}
        for r in rels:
            made = by_ref.get(r["id"])
            r["implementation"] = {
                "key": made["key"] if made else None,
                "placement": made["placement"] if made else None,
                "exclusive_group": made["exclusive_group"] if made else None,
                "verb_group": made["verb_group"] if made else None,
            }
        count = collections.Counter
        ras = self.meta["relationship_attributes"]
        live_rel = {r["ref"] for r in relations}
        counts = {
            "blocks": len(types),
            "attributes": len(attributes),
            "attribute_disposition": dict(
                sorted(count(a["disposition"] for a in attributes).items())
            ),
            "stored_fields": sum(len(s["fields"]) for t in types for s in t["fields_schema"]),
            "required_fields": sum(
                f["required"] for t in types for s in t["fields_schema"] for f in s["fields"]
            ),
            "approval_rules": sum(len(t["approval_rules"]) for t in types),
            "approval_check": dict(
                sorted(
                    count(
                        re.split(r"[:]| REL", a["implementation"]["approval_check"])[0]
                        for a in attributes
                        if a["implementation"]["approval_check"]
                    ).items()
                )
            ),
            "relationships": len(rels),
            "relationship_disposition": dict(sorted(count(r["disposition"] for r in rels).items())),
            "relation_types_created": len(relations),
            "relation_keys_reused": sum(
                not r["key"].startswith(("govorgRel",)) and not r["key"].endswith("Successor")
                for r in relations
            ),
            "relation_types_with_source_limit": sum(
                r["max_sources_per_target"] == 1 for r in relations
            ),
            "relation_types_mandatory": sum(r["target_mandatory"] for r in relations),
            "impact_direction": dict(
                sorted(count(r["impact_propagation"] for r in relations).items())
            ),
            "relationship_attribute_rows": len(ras),
            "relationship_attributes_replaced": sum(
                ra.get("amendment", {}).get("change") == "replaced" for ra in ras
            ),
            "relationship_attributes_on_deferred": sum(
                ra["Target ID"] not in live_rel
                and ra.get("amendment", {}).get("change") != "replaced"
                for ra in ras
            ),
            "relationship_attributes_created": sum(len(r["attributes_schema"]) for r in relations),
            "dga_rows": sum(
                len(self.spec["traceability"][k]) for k in ("attributes", "relationships")
            )
            + sum(
                bool(t["DGA building block (original)"])
                for t in self.spec["traceability"]["building_blocks"]
            ),
            "amended_attributes": sum("amendment" in a for a in attributes),
            "amendments_by_decision": dict(
                sorted(
                    count(
                        x["amendment"]["decision"]
                        for x in [*attributes, *rels, *ras]
                        if "amendment" in x
                    ).items()
                )
            ),
        }
        self.counts = counts
        self.spec["version"] = SPEC_VERSION
        self.spec["amendment_record"] = {
            "baseline_file": BASELINE.name,
            "baseline_sha256": self.baseline_sha,
            "approved": "2026-12-23, repository owner, 17 amendments",
            "release": VERSION,
            "counts": counts,
            "exclusive_groups": am.EXCLUSIVE_GROUPS,
            "cycle_rules": {
                v: {"policy": r[0], "family": r[1], "reason": r[2]} for v, r in self.cycles.items()
            },
            "placement": {**self.semantics["placement"], "relationships": am.PLACEMENT},
        }
        self.spec["summary_baseline"] = self.spec["summary"]
        self.spec["summary"] = {
            **self.spec["summary"],
            **{
                "semantic_attribute_entries": counts["attributes"],
                "attribute_disposition": counts["attribute_disposition"],
                "semantic_relationship_definitions": counts["relationships"],
                "relationship_disposition": counts["relationship_disposition"],
                "relationship_attribute_assignments": counts["relationship_attribute_rows"],
            },
        }
        self.spec["semantics"] = {
            **self.semantics,
            "verbs": {
                v: {"group": r[0], "rule": r[1], "rule_ar": r[2]} for v, r in self.verbs.items()
            },
        }
        return self.files(types, relations)

    def files(self, types: list[dict], relations: list[dict]) -> dict[Path, str]:
        out: dict[Path, str] = {}

        def js(value, compact: bool = False) -> str:
            text = (
                json.dumps(value, ensure_ascii=False, separators=(",", ":"))
                if compact
                else json.dumps(value, ensure_ascii=False, indent=1)
            )
            return text + "\n"

        def sheet(name: str, head: list[str], rows: list[list]) -> None:
            buf = io.StringIO()
            w = csv.writer(buf, lineterminator="\n")
            w.writerow(head)
            w.writerows(rows)
            out[DEV / name] = "\ufeff" + buf.getvalue()

        attributes, rels = self.meta["attributes"], self.meta["relationships"]
        targets = {a["id"]: a["implementation"]["storage"] for a in attributes}
        ref = re.compile(r"[A-Z]{2}-\d{2}-A\d{3}")
        trace = {
            "blocks": [
                [t["DGA building block (original)"], t["Target block ID"]]
                for t in self.trace("building_blocks")
                if t["DGA building block (original)"]
            ],
            "attributes": [
                [
                    f"{t['Block ID']} #{t['DGA #']} {t['Source attribute']}",
                    {i: targets[i] for i in ref.findall(t["FC02 attribute IDs"])},
                ]
                for t in self.trace("attributes")
            ],
            "relationships": [
                [t["Source Row ID"], t["Canonical ID"]] for t in self.trace("relationships")
            ],
        }
        deferred = {
            "attributes": [
                {"ref": a["id"], "label": a["definition"]["English name"], "reason": a["reason"]}
                for a in attributes
                if a["disposition"] == "deferred_extension"
            ],
            "relationships": [
                {
                    "ref": r["id"],
                    "label": " ".join(
                        r["definition"][k] for k in ("Source", "Forward label", "Target")
                    ),
                    "reason": r["reason"],
                }
                for r in rels
                if r["disposition"] == "deferred_optional"
            ],
        }
        slug = {c: c.lower().replace(" ", "_") for c in am.CATEGORIES.values()}
        content: dict[str, object] = {
            f"blocks/{slug[c]}.json": [t for t in types if t["category"] == c] for c in slug
        }
        content |= {
            "relations.json": relations,
            "deferred.json": deferred,
            "native.json": self.native(rels),
            "trace.json": trace,
            "semantics.json": {
                **self.semantics,
                "placement": {**self.semantics["placement"], "relationships": am.PLACEMENT},
            },
        }
        self.hash = hashlib.sha256(
            json.dumps(content, ensure_ascii=False, sort_keys=True).encode()
        ).hexdigest()
        for name, value in content.items():
            out[OUT / name] = js(value)
        legacy = self.legacy
        ours = {t["key"] for t in types}
        out[OUT / "release.json"] = js(
            {
                "profile": "govorg",
                "version": VERSION,
                "specification": SPEC_VERSION,
                "baseline_sha256": self.baseline_sha,
                "hash": self.hash,
                "counts": self.counts,
                "retired_types": sorted(set(legacy["types"]) - ours),
            }
        )
        out[DEV / "GovOrg-EA-Metamodel-FC06.1-Implementation-Specification.json"] = js(
            self.spec, compact=True
        )
        out[DEV / "counts.json"] = js(self.counts)
        sheet(
            "block-mapping.csv",
            [
                "Block ID",
                "GovOrg name",
                "Arabic name",
                "Layer",
                "Card type key",
                "Basis",
                "Stored fields",
                "Approval rules",
            ],
            [
                [
                    t["ref"],
                    t["label"],
                    t["translations"]["label"]["ar"],
                    t["category"],
                    t["key"],
                    "new" if t["ref"] in am.NEW_KEYS else "key reused",
                    sum(len(s["fields"]) for s in t["fields_schema"]),
                    len(t["approval_rules"]),
                ]
                for t in types
            ],
        )
        sheet(
            "attribute-mapping.csv",
            [
                "Attribute ID",
                "Card type key",
                "English name",
                "Arabic name",
                "Data type",
                "FC06 disposition",
                "Final disposition",
                "Storage",
                "Decision",
                "Requirement level",
                "Approval check",
                "Note",
            ],
            [
                [
                    a["id"],
                    self.keys[a["definition"]["Block ID"]],
                    a["definition"]["English name"],
                    a["definition"]["Arabic name"],
                    a["definition"]["Data type"],
                    (a.get("amendment") or {}).get(
                        "disposition_before",
                        ""
                        if (a.get("amendment") or {}).get("change") == "added"
                        else a["disposition"],
                    ),
                    a["disposition"],
                    a["implementation"]["storage"],
                    (a.get("amendment") or {}).get("decision", ""),
                    a["definition"]["Requirement level"],
                    a["implementation"]["approval_check"] or "",
                    (a.get("amendment") or {}).get("note", ""),
                ]
                for a in attributes
            ],
        )
        out[DEV / "decision-register.md"] = self.register(attributes)
        out[DEV / "cycle-policy.md"] = self.cycle_policy(rels)
        made = {r["ref"]: r for r in relations}
        sheet(
            "relationship-mapping.csv",
            [
                "Relationship ID",
                "Source key",
                "Forward label",
                "Target key",
                "Inverse label",
                "Storage key",
                "Disposition",
                "Max sources per target",
                "Mandatory for target",
                "Exclusive group",
                "Placement",
                "Verb group",
                "Purpose",
                "Direct only",
                "Impact direction",
                "Attributes",
                "Circle policy",
                "Circle family",
                "DGA mapped",
                "Decision",
            ],
            [
                [
                    r["id"],
                    self.keys[r["definition"]["Source ID"]],
                    r["definition"]["Forward label"],
                    self.keys[r["definition"]["Target ID"]],
                    r["definition"]["Inverse label"],
                    (
                        made[r["id"]]["key"]
                        if r["id"] in made
                        else "native: " + r["definition"]["Persistence method"]
                        if r["disposition"] == "native_projection"
                        else "not created"
                    ),
                    r["disposition"],
                    *self.rel_columns(made.get(r["id"])),
                    *self.cycle(r["definition"]["Forward label"])[:2],
                    "yes" if r["dga_source_mapped"] else "",
                    (r.get("amendment") or {}).get("decision", ""),
                ]
                for r in rels
            ],
        )
        return out

    def register(self, attributes: list[dict]) -> str:
        """The decision register: the 26 decisions, then the 184 open FC06 items."""
        lines = [
            "# Decision register",
            "",
            "Generated by `scripts/govorg/build.py`. Do not edit by hand.",
            "",
            "## Cross-cutting decisions",
            "",
            "| ID | Subject | Final decision | Your amendment | Built in |",
            "|---|---|---|---|---|",
        ]
        lines += ["| " + " | ".join(row) + " |" for row in table("decisions.txt")]
        rows = []
        for a in attributes:
            flag, override = "decision_review" in a, "proposed_override" in a
            if not (flag or override):
                continue
            change = a.get("amendment") or {}
            kind = " + ".join(n for n, on in (("Flag", flag), ("Override", override)) if on)
            rows.append(
                f"| {a['id']} | {a['definition']['Building block']} | "
                f"{a['definition']['English name']} | {kind} | "
                f"{a['implementation']['storage']} | {change.get('decision', 'As FC06')} | "
                f"{change.get('note', '')} |"
            )
        lines += [
            "",
            f"## The {len(rows)} open attribute items of FC06",
            "",
            "| ID | Block | Attribute | Type | Stored in | Decision | Note |",
            "|---|---|---|---|---|---|---|",
            *rows,
            "",
        ]
        return "\n".join(lines)

    def cycle(self, verb: str) -> tuple:
        """``(policy, family, reason)`` of a verb."""
        return self.cycles.get(verb, ("allow", "", ""))

    def closing(self, rels: list[dict]) -> set[str]:
        """The relationships that can be part of a circle of one meaning: links of
        their family, or of their verb alone, lead from the target back to the source."""
        ends = {}
        for r in rels:
            d = r["definition"]
            family = self.cycle(d["Forward label"])[1] or d["Forward label"]
            ends.setdefault(family, []).append((r["id"], d["Source ID"], d["Target ID"]))
        out = set()
        for links in ends.values():
            for rid, src, dst in links:
                reached, frontier = {dst}, {dst}
                while frontier:
                    frontier = {t for _, s, t in links if s in frontier} - reached
                    reached |= frontier
                if src in reached:
                    out.add(rid)
        return out

    def cycle_policy(self, rels: list[dict]) -> str:
        """The circle classification of every relationship (GD-27)."""
        closing = self.closing(rels)
        loose = [
            r["id"]
            for r in rels
            if r["id"] in closing and r["definition"]["Forward label"] not in self.cycles
        ]
        if loose:
            raise SystemExit(f"no circle rule in cycle_rules.txt for {loose}")
        unused = set(self.cycles) - {r["definition"]["Forward label"] for r in rels}
        if unused:
            raise SystemExit(f"cycle_rules.txt names unknown verbs: {sorted(unused)}")
        words = {"prevent": "Prevent", "warn": "Report", "allow": "Allow"}

        def where(r: dict) -> str:
            how = r["definition"]["Persistence method"]
            if r["disposition"] == "deferred_optional":
                return "deferred, not in the metamodel yet"
            if how == "Native hierarchy":
                return "parent of the card"
            if how == "Model designer link":
                return "model designer, by model level"
            if how.startswith("Model workspace"):
                return "model workspace"
            return "relationship"

        def row(r: dict, *cells: str) -> str:
            d = r["definition"]
            return (
                "| "
                + " | ".join([r["id"], d["Source"], d["Forward label"], d["Target"], *cells])
                + " |"
            )

        def policy(r: dict) -> str:
            return words[self.cycle(r["definition"]["Forward label"])[0]]

        counts = {
            w: (
                sum(policy(r) == w for r in rels),
                sum(policy(r) == w and r["id"] in closing for r in rels),
            )
            for w in words.values()
        }
        self.counts["cycle_policy"] = {
            w.lower(): {"relationships": a, "can_form_a_circle": b} for w, (a, b) in counts.items()
        }
        lines = [
            "# Circle policy of every relationship",
            "",
            "Generated by `scripts/govorg/build.py` from `scripts/govorg/cycle_rules.txt`. Do not edit by hand.",
            "",
            "- **Prevent**: a link that closes a circle is refused, over any number of links.",
            "- **Report**: the link is stored, and the circle is listed in the Data Quality report.",
            "- **Allow**: a circle is normal, or cannot form.",
            "",
            "Whatever the policy, a card is never linked to itself.",
            "",
            "Relationships of one family count together. The parent of a card counts as a link of the "
            "family `structure` and, upwards, of `contribution`. The successor of a card counts as a link of `replacement`.",
            "",
            "| Policy | Relationships | Of these, can form a circle |",
            "|---|---|---|",
            *(f"| {w} | {a} | {b} |" for w, (a, b) in counts.items()),
            f"| Total | {len(rels)} | {len(closing)} |",
            "",
            f"## The {len(closing)} relationships that can form a circle",
            "",
            "| ID | Source | Relationship | Target | Policy | Family | Stored as | Reason |",
            "|---|---|---|---|---|---|---|---|",
            *(
                row(
                    r,
                    policy(r),
                    *self.cycle(r["definition"]["Forward label"])[1:2],
                    where(r),
                    self.cycle(r["definition"]["Forward label"])[2],
                )
                for r in rels
                if r["id"] in closing
            ),
            "",
            f"## All {len(rels)} relationships",
            "",
            "| ID | Source | Relationship | Target | Policy | Family | Can form a circle |",
            "|---|---|---|---|---|---|---|",
            *(
                row(
                    r,
                    policy(r),
                    self.cycle(r["definition"]["Forward label"])[1],
                    "yes" if r["id"] in closing else "no",
                )
                for r in rels
            ),
            "",
        ]
        return "\n".join(lines)

    @staticmethod
    def rel_columns(m: dict | None) -> list:
        if m is None:
            return [""] * 9
        return [
            m["max_sources_per_target"] or "",
            "yes" if m["target_mandatory"] else "",
            m["exclusive_group"] or "",
            m["placement"] or "",
            m["verb_group"],
            m["purpose"],
            "yes" if m["direct_only"] else "",
            m["impact_propagation"],
            "; ".join(a["label"] for a in m["attributes_schema"]),
        ]

    def trace(self, part: str) -> list[dict]:
        return self.spec["traceability"][part]


def main() -> int:
    build = Build()
    files = build.run()
    ledger_path = HERE / "releases.json"
    ledger = json.loads(ledger_path.read_text(encoding="utf-8"))
    recorded = ledger.get(VERSION)
    if "--check" in sys.argv:
        stale = [
            str(p.relative_to(ROOT))
            for p, text in files.items()
            if not p.exists() or p.read_text(encoding="utf-8") != text
        ]
        if recorded != build.hash:
            stale.append(f"releases.json: {VERSION} is recorded with another hash")
        print("\n".join(stale) or "GovOrg files match a rebuild")
        return 1 if stale else 0
    if recorded not in (None, build.hash) and "--rehash" not in sys.argv:
        raise SystemExit(f"{VERSION} is already recorded with other content; raise VERSION")
    for path, text in files.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8", newline="\n")
    ledger[VERSION] = build.hash
    ledger_path.write_text(json.dumps(ledger, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(json.dumps(build.counts, indent=1, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
