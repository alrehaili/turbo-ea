from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel

Names = dict[str, str]


class WorkbookFieldChange(BaseModel):
    column: Names
    old: Any = None
    new: Any = None


class WorkbookRowChange(BaseModel):
    sheet: str
    row: int
    kind: Literal["card", "relationship"]
    action: Literal["create", "update"]
    name: str
    fields: list[WorkbookFieldChange]
    #: The collection assignment whose file holds the row, in a joint import.
    file: str | None = None


class WorkbookIssue(BaseModel):
    """One thing the reader has to know about a cell, row or sheet. ``code``
    is what the web app translates; ``message`` is set when a shared rule
    refused the row."""

    level: Literal["error", "warning"]
    code: str
    sheet: str
    row: int | None = None
    column: Names | None = None
    params: dict[str, Any] = {}
    message: str | None = None
    file: str | None = None


class WorkbookSheetCount(BaseModel):
    sheet: str
    created: int
    updated: int
    unchanged: int
    errors: int


class WorkbookResult(BaseModel):
    """What a workbook changes. ``digest`` stands for exactly these changes:
    the import takes it back and refuses when they are no longer the same."""

    applied: bool
    digest: str
    created: int
    updated: int
    unchanged: int
    errors: int
    warnings: int
    sheets: list[WorkbookSheetCount]
    changes: list[WorkbookRowChange]
    issues: list[WorkbookIssue]
    #: The lists above are cut at a fixed length; the counts never are.
    truncated: bool
