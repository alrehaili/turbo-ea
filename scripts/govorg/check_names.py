#!/usr/bin/env python3
"""Fail when feature code names a card type or relation type that GovOrg does not have.

Feature code asks ``app/services/semantics.py`` (backend) or
``src/lib/semantics.ts`` (frontend) for a role instead (WP3.1). A name here
means the feature silently shows nothing on a GovOrg database.

    python scripts/govorg/check_names.py

``ALLOWED`` lists the files that may still name them, each with the work package
that resolves it, its reason and how many names it has (``--list`` prints them). A file that names more, or fewer, fails: the count only
goes down, and it is lowered in the same change.
"""

from __future__ import annotations

import ast
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEFINITION = ROOT / "backend/app/metamodel/govorg"

#: The card types GovOrg retires, and the delivery type it moves (GD-15).
TYPES = (
    "BeneficiaryPersona BusinessContext Channel DataDictionary DataExchange DataProduct DataTerm"
    " ITComponent Journey JourneyImprovement Organization Platform Provider SecurityControl"
    " SecurityFunction TechCategory Initiative"
).split()
RELATION = re.compile(
    r"\brel(?:App|BizCtx|Data(?:Obj|Exchange|Product)|GovService|ITC|Initiative|Interface|Nora"
    r"|Objective|Org|Platform|Process|Provider)[A-Za-z0-9]+\b"
)

#: Not feature code: the standard metamodel itself, what converts to or from it,
#: and the registries that say which names belong to which metamodel.
SKIPPED = re.compile(
    r"backend/app/(metamodel/|services/(seed|migration/"
    r"|semantics\.py|type_groups\.py|impact_semantics\.py))"
    r"|frontend/src/(lib/semantics\.ts|theme/|i18n/|types/)|\.test\.tsx?$|/test/"
)

#: file: (names, the work package that resolves it, why it is there today).
#: Empty since WP3.7: feature code names no retired type. A new entry needs an
#: open package in OPEN_PACKAGES.
ALLOWED: dict[str, tuple[int, str, str]] = {}


def _relations() -> frozenset[str]:
    rows = json.loads((DEFINITION / "relations.json").read_text(encoding="utf-8"))
    return frozenset(row["key"] for row in rows)


def _python_strings(source: str) -> list[tuple[int, str]]:
    """Every string in the code; a docstring says nothing to a database."""
    tree = ast.parse(source)
    prose = {
        id(node.value)
        for node in ast.walk(tree)
        if isinstance(node, ast.Expr) and isinstance(node.value, ast.Constant)
    }
    return [
        (node.lineno, node.value)
        for node in ast.walk(tree)
        if isinstance(node, ast.Constant)
        and isinstance(node.value, str)
        and id(node) not in prose
    ]


_COMMENT = re.compile(r"/\*.*?\*/|(?<![:\"'`/])//[^\n]*", re.S)
_TS_NAME = re.compile(
    r"([\"'`])(" + "|".join(TYPES) + r")\1"
    r"|[?&]\w*type=(" + "|".join(TYPES) + r")\b"
    r"|(?<![\w.])(" + "|".join(TYPES) + r"):(?=\s*[\[{\"'`\w])"
)


def _typescript_names(source: str) -> list[tuple[int, str]]:
    code = _COMMENT.sub(lambda m: re.sub(r"[^\n]", " ", m.group()), source)
    found = [
        (m.start(), next(g for g in m.groups()[1:] if g))
        for m in _TS_NAME.finditer(code)
    ]
    found += [(m.start(), m.group()) for m in RELATION.finditer(code)]
    return [(code.count("\n", 0, at) + 1, name) for at, name in found]


def names(path: Path, known: frozenset[str]) -> list[tuple[int, str]]:
    source = path.read_text(encoding="utf-8")
    if path.suffix != ".py":
        return [
            (line, name)
            for line, name in _typescript_names(source)
            if name not in known
        ]
    out = []
    for line, text in _python_strings(source):
        if text in TYPES:
            out.append((line, text))
        out += [(line, key) for key in RELATION.findall(text) if key not in known]
    return out


def _registry_errors() -> list[str]:
    """Every GovOrg name in the backend registry is in the GovOrg definition."""
    sys.path.insert(0, str(ROOT / "backend"))
    from app.services import semantics

    blocks = [
        block
        for path in sorted((DEFINITION / "blocks").glob("*.json"))
        for block in json.loads(path.read_text(encoding="utf-8"))
    ]
    types = {block["key"]: block for block in blocks}
    fields = {
        field["key"]
        for block in blocks
        for section in block["fields_schema"]
        for field in section["fields"]
    }
    known = _relations()
    out = [
        f"semantics: {role} names the card type {key}, which GovOrg does not have"
        for role, (_standard, keys) in semantics._TYPES.items()
        for key in keys
        if key not in types
    ]
    out += [
        f"semantics: {role} names the relation type {link.key}, which GovOrg does not have"
        for role, (_standard, links) in semantics._LINKS.items()
        for link in links
        if link.key not in known
    ]
    out += [
        f"semantics: {role} names the field {key}, which GovOrg does not have"
        for role, (_standard, key) in semantics._FIELDS.items()
        if key and key not in fields
    ]
    out += [
        f"semantics: the concept context names {key}, which GovOrg does not have"
        for key in (*semantics._CONCEPT_CONTEXT[1], *semantics._CONCEPT_LINKS[1])
        if key not in types and key not in known
    ]
    return out


#: Packages that may still hold an exception. Remove a package when it is accepted.
OPEN_PACKAGES: tuple[str, ...] = ()


def main() -> int:
    if "--list" in sys.argv:
        for name, (count, package, reason) in sorted(
            ALLOWED.items(), key=lambda item: (item[1][1], item[0])
        ):
            print(f"| {package} | `{name}` | {count} | {reason} |")
        return 0
    known = _relations()
    failures = _registry_errors()
    failures += [
        f"{name}: the exception names {package or 'no package'}, which is not open"
        for name, (_count, package, reason) in ALLOWED.items()
        if package not in OPEN_PACKAGES or not reason
    ]
    files = [
        *(ROOT / "backend/app").rglob("*.py"),
        *(ROOT / "frontend/src").rglob("*.ts"),
        *(ROOT / "frontend/src").rglob("*.tsx"),
    ]
    seen = set()
    for path in sorted(files):
        name = path.relative_to(ROOT).as_posix()
        if SKIPPED.search(name):
            continue
        found = names(path, known)
        allowed = ALLOWED.get(name, (0, "", ""))[0]
        if found:
            seen.add(name)
        if len(found) == allowed:
            continue
        failures.append(f"{name}: {len(found)} names, {allowed} allowed")
        failures += [f"  line {line}: {what}" for line, what in sorted(found)]
    failures += [
        f"{name}: allowed, but names none" for name in sorted(ALLOWED.keys() - seen)
    ]
    if failures:
        print("\n".join(failures))
        print("\nAsk semantics for the role instead of naming the type.")
        return 1
    print(f"No new hard-coded name; {len(ALLOWED)} files listed with a reason.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
