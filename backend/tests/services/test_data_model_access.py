"""Per-model access rules for the Data Model Designer. Pure: no database."""

from __future__ import annotations

import uuid

from app.models.data_model import DataModel
from app.services.audit_log import validate_details
from app.services.data_model.access import level_for, share_items

OWNER = uuid.uuid4()
OTHER = uuid.uuid4()


def _model(access: str = "open", owner: uuid.UUID | None = OWNER) -> DataModel:
    return DataModel(id=uuid.uuid4(), name="M", kind="logical", access=access, owner_id=owner)


def test_admin_manages_any_model():
    assert level_for(_model("restricted"), OTHER, None, admin=True) == "manage"
    assert level_for(_model("open", owner=None), OTHER, None, admin=True) == "manage"


def test_owner_manages_their_model_open_or_restricted():
    assert level_for(_model("open"), OWNER, None, admin=False) == "manage"
    assert level_for(_model("restricted"), OWNER, None, admin=False) == "manage"


def test_open_model_is_editable_by_anyone_the_role_allows():
    assert level_for(_model("open"), OTHER, None, admin=False) == "edit"
    # A share on an open model changes nothing.
    assert level_for(_model("open"), OTHER, "view", admin=False) == "edit"


def test_restricted_model_follows_the_share():
    m = _model("restricted")
    assert level_for(m, OTHER, "view", admin=False) == "view"
    assert level_for(m, OTHER, "edit", admin=False) == "edit"


def test_restricted_model_is_hidden_without_a_share():
    m = _model("restricted")
    assert level_for(m, OTHER, None, admin=False) is None
    assert level_for(m, OTHER, "manage", admin=False) is None


def test_ownerless_restricted_model_is_hidden_from_everyone_but_admins():
    m = _model("restricted", owner=None)
    assert level_for(m, OTHER, None, admin=False) is None
    assert level_for(m, OWNER, None, admin=False) is None


def test_share_items_name_people_and_levels():
    a, b, c, d = (uuid.uuid4() for _ in range(4))
    names = {a: "Ana", b: "Bo", c: "Cy"}
    old = {a: "view", b: "edit", c: "view"}
    new = {a: "edit", c: "view", d: "view"}
    items = share_items(old, new, names)
    assert items == [
        {"kind": "data_share.added", "user": str(d), "level": "view"},
        {"kind": "data_share.removed", "user": "Bo"},
        {"kind": "data_share.changed", "user": "Ana", "old": "view", "new": "edit"},
    ]
    assert validate_details({"items": items}) == {"items": items}


def test_share_items_empty_when_nothing_changed():
    a = uuid.uuid4()
    assert share_items({a: "view"}, {a: "view"}, {a: "Ana"}) == []
