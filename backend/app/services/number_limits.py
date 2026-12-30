"""The limits a number field may set: ``min`` and ``integer`` in its definition.

One rule for every writer and for the inventory check. A field without limits
accepts any number, as before. 0 is a value like any other; empty is not one.
"""

from __future__ import annotations

from typing import Any


def number_problem(field: dict, value: Any) -> str | None:
    """Why ``value``, already a finite number, does not fit ``field``."""
    least = field.get("min")
    if isinstance(least, (int, float)) and not isinstance(least, bool) and value < least:
        return f"must be {least} or more"
    if field.get("integer") and value != int(value):
        return "must be a whole number"
    return None
