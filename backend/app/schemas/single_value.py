"""One field, one value, any language (GD-50).

What people enter is stored once, in the language they wrote it in. Requests
that still carry a language-specific copy are refused: dropping it silently
would lose the text without anybody noticing.
"""

from __future__ import annotations

import json
from typing import Any

from pydantic import BaseModel, model_validator

#: Fields earlier versions accepted for a second language, and what replaces each.
RETIRED_FIELDS: dict[str, str] = {
    "translations": "name, description and alias",
    "name_ar": "name",
    "title_ar": "title",
    "text_ar": "text",
    "items_ar": "items",
}


def retired_field_message(field: str) -> str:
    return (
        f"'{field}' is no longer supported. "
        f"Enter the text in {RETIRED_FIELDS[field]}, in any language."
    )


def retired_text_problem(row: dict[str, Any]) -> str | None:
    """Why a reference model row of an older transfer bundle must not land.

    An empty second-language value says nothing and passes; a filled one would
    be lost, in its own column or inside a panel of the narrative.
    """
    narrative = row.get("narrative")
    if isinstance(narrative, str):
        narrative = json.loads(narrative) if narrative.strip() else None
    panels = (narrative or {}).get("panels") or []
    for held in (row, *panels):
        for field in RETIRED_FIELDS:
            if held.get(field):
                return f"{row.get('name')!r}: {retired_field_message(field)}"
    return None


class SingleValueContent(BaseModel):
    """A request body that refuses the retired language-specific fields."""

    @model_validator(mode="before")
    @classmethod
    def refuse_retired_fields(cls, data: Any) -> Any:
        if isinstance(data, dict):
            held = [field for field in RETIRED_FIELDS if field in data]
            if held:
                raise ValueError(" ".join(retired_field_message(field) for field in held))
        return data
