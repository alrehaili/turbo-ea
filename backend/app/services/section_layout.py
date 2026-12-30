"""Keep a card type's display settings with their sections when the sections change.

``section_config`` addresses a custom section by position (``custom:2``) or, on
older databases, by its name. Both go wrong the moment a section is added, removed,
moved or renamed: a stored "hidden" or "open" would land on another section.
"""

from __future__ import annotations

import copy
from collections.abc import Mapping
from typing import Any

_PREFIX = "custom:"
_ORDER = "__order"


def section_names(schema: Any) -> list[str]:
    """The sections ``custom:N`` counts: all of them except ``__description``."""
    return [
        str(s.get("section"))
        for s in (schema if isinstance(schema, list) else [])
        if isinstance(s, dict) and s.get("section") != "__description"
    ]


def carry_section_config(
    config: Any, before: Any, after: Any, continues: Mapping[str, str] | None = None
) -> dict:
    """``config`` for the sections of ``after``: each setting follows its section
    by name, the settings of a section that is gone are dropped, and a new section
    takes its place in a stored order beside the sections it replaces.

    ``continues`` names, for a section that was renamed or split off, the section
    of ``before`` whose settings and place it takes over."""
    out = copy.deepcopy(config) if isinstance(config, dict) else {}
    old, new = section_names(before), section_names(after)
    if old == new or not out:
        return out
    now: dict[str, list[int]] = {}
    for i, name in enumerate(new):
        now.setdefault((continues or {}).get(name, name), []).append(i)

    def moved(key: str) -> list[str]:
        """The keys of the same section now; none when it is gone."""
        if not key.startswith(_PREFIX):
            return [new[i] for i in now.get(key, [])] if key in old else [key]
        at = key[len(_PREFIX) :]
        name = old[int(at)] if at.isdigit() and int(at) < len(old) else ""
        return [f"{_PREFIX}{i}" for i in now.get(name, [])]

    order = out.pop(_ORDER, None)
    carried = {k: copy.deepcopy(v) for key, v in out.items() for k in moved(key)}
    if isinstance(order, list) and order:
        kept: list[str] = []
        at = None
        for key in order:
            custom = isinstance(key, str) and key.startswith(_PREFIX)
            if custom and at is None:
                at = len(kept)
            kept += moved(key) if custom else [key]
            if custom and moved(key):
                at = len(kept)
        added = [k for i in range(len(new)) if (k := f"{_PREFIX}{i}") not in kept]
        at = len(kept) if at is None else at
        carried[_ORDER] = kept[:at] + added + kept[at:]
    return carried
