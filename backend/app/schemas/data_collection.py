from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Message = Annotated[str, StringConstraints(strip_whitespace=True, max_length=5000)]
Content = Literal["current", "blank"]
TypeKeys = Annotated[list[str], Field(min_length=1, max_length=500)]


class _Change(BaseModel):
    """A partial update: what is left out stays, and only ``nullable`` clears."""

    model_config = ConfigDict(extra="forbid")

    @model_validator(mode="after")
    def _no_empty_required_value(self) -> Self:
        for key in self.model_fields_set - self._nullable():
            if getattr(self, key) is None:
                raise ValueError(f"{key} cannot be empty")
        return self

    @classmethod
    def _nullable(cls) -> set[str]:
        return set()


class RoundCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Name
    due_date: date
    message: Message | None = None


class RoundUpdate(_Change):
    name: Name | None = None
    due_date: date | None = None
    message: Message | None = None

    @classmethod
    def _nullable(cls) -> set[str]:
        return {"message"}


class AssignmentCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    unit_card_id: uuid.UUID
    type_keys: TypeKeys
    content: Content = "current"
    include_unowned: bool = False
    contact_user_id: uuid.UUID | None = None
    contact_name: Name | None = None


class AssignmentUpdate(_Change):
    type_keys: TypeKeys | None = None
    content: Content | None = None
    include_unowned: bool | None = None
    contact_user_id: uuid.UUID | None = None
    contact_name: Name | None = None

    @classmethod
    def _nullable(cls) -> set[str]:
        return {"contact_user_id", "contact_name"}


class PersonOut(BaseModel):
    id: uuid.UUID
    display_name: str


class UnitOut(BaseModel):
    id: uuid.UUID
    name: str


class AssignmentOut(BaseModel):
    id: uuid.UUID
    unit: UnitOut
    type_keys: list[str]
    content: Content
    include_unowned: bool
    contact: PersonOut | None
    contact_name: str | None
    status: str
    comment: str | None
    #: Days past the due date while the file is still with the department.
    days_late: int
    #: The name of the returned file; ``None`` when there is none, or no longer.
    file_name: str | None
    returned_at: datetime | None
    #: What the import added and changed.
    created: int | None
    updated: int | None


class SendBack(BaseModel):
    model_config = ConfigDict(extra="forbid")

    comment: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=5000)]


class Decision(BaseModel):
    """What to do with a row that describes something already recorded: ``same``
    fills only what is empty there, ``leave_out`` skips the row."""

    model_config = ConfigDict(extra="forbid")

    assignment_id: uuid.UUID
    sheet: str = Field(max_length=100)
    row: int = Field(ge=1)
    action: Literal["same", "leave_out"]


class JointPreview(BaseModel):
    model_config = ConfigDict(extra="forbid")

    assignment_ids: list[uuid.UUID] = Field(min_length=1, max_length=100)
    lang: Literal["en", "ar"] = "en"
    decisions: list[Decision] = Field(default_factory=list, max_length=50_000)


class JointImport(JointPreview):
    digest: str = Field(max_length=64)


class Asked(BaseModel):
    """An assignment as its contact sees it."""

    id: uuid.UUID
    round_name: str
    message: str | None
    due_date: date
    unit: UnitOut
    type_keys: list[str]
    content: Content
    status: str
    comment: str | None
    days_late: int
    file_name: str | None
    returned_at: datetime | None


class Progress(BaseModel):
    """The cards a department owns of the building blocks it was asked for."""

    assignment_id: uuid.UUID
    cards: int
    drafts: int
    submitted: int
    ready: int


class RoundOut(BaseModel):
    id: uuid.UUID
    name: str
    message: str | None
    due_date: date
    created_at: datetime
    #: Departments asked, of those the reader can see.
    assignments: int
    #: Of these, the ones whose file is still out after the due date.
    late: int


class RoundCopy(RoundOut):
    #: Departments of the earlier round that can no longer be asked.
    left_out: list[str]


class RoundDetail(BaseModel):
    id: uuid.UUID
    name: str
    message: str | None
    due_date: date
    created_at: datetime
    assignments: list[AssignmentOut]
    #: Building blocks a unit can own; the others come blank or with all cards.
    ownable_types: list[str]
