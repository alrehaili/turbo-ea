"""An observed model keeps to what its source said (``services/data_model/observed``)."""

from __future__ import annotations

import pytest

from app.services.data_model import observed
from app.services.data_model import semantic as sm
from app.services.data_model.fixtures import sid

PEOPLE, TEAMS, MINE = sid("obs", "people"), sid("obs", "teams"), sid("obs", "mine")
P_ID, P_MAIL, P_TEAM = sid("obs", "p.id"), sid("obs", "p.mail"), sid("obs", "p.team")
T_ID, T_ORG = sid("obs", "t.id"), sid("obs", "t.org")
PK_P, PK_T, FK = sid("obs", "pk_p"), sid("obs", "pk_t"), sid("obs", "fk")
NEW = sid("obs", "new")


def _column(oid, entity, name, *, basis="source", nullable=False, ordinal=0):
    return sm.Attribute(
        oid,
        entity,
        name,
        "integer",
        nullable,
        ordinal,
        native_type="bigint",
        nullable_known=basis != "unknown",
        physical={"nullable_basis": basis, "length": 8},
    )


def _facts() -> sm.ModelState:
    """What the catalog said: people and teams, one foreign key."""
    state = sm.ModelState(kind="physical")
    for oid, name in ((PEOPLE, "people"), (TEAMS, "teams")):
        state.entities[oid] = sm.Entity(
            oid, name, namespace="db.app", source_ref={"fqn": f"db.app.{name}"}
        )
    for attr in (
        _column(P_ID, PEOPLE, "id"),
        _column(P_MAIL, PEOPLE, "mail", basis="unknown", nullable=True, ordinal=1),
        _column(P_TEAM, PEOPLE, "team_id", nullable=True, ordinal=2),
        _column(T_ID, TEAMS, "id"),
        _column(T_ORG, TEAMS, "org", ordinal=1),
    ):
        state.attributes[attr.id] = attr
    state.keys[PK_P] = sm.Key(PK_P, PEOPLE, "primary", "people_pkey", (P_ID,))
    state.keys[PK_T] = sm.Key(
        PK_T, TEAMS, "alternate", "teams_key", (T_ID, T_ORG), order_verified=False
    )
    state.relationships[FK] = sm.Relationship(
        FK, "people_team_fkey", TEAMS, PEOPLE, parent_min_known=False, source_ref={"id": "x"}
    )
    return state


def _refused(*ops: dict, start: sm.ModelState | None = None) -> list[str]:
    before = start or _facts()
    after, _ = sm.apply_ops(before, list(ops))
    return observed.violations(before, after, _facts(), sm.diff(before, after))


@pytest.mark.parametrize(
    ("op", "about"),
    [
        ({"op": "entity.update", "id": PEOPLE, "name": "persons"}, PEOPLE),
        ({"op": "entity.update", "id": PEOPLE, "namespace": "other"}, PEOPLE),
        ({"op": "attribute.update", "id": P_ID, "name": "pid"}, P_ID),
        ({"op": "attribute.update", "id": P_ID, "native_type": "integer"}, P_ID),
        ({"op": "attribute.update", "id": P_ID, "length": 4}, P_ID),
        ({"op": "attribute.update", "id": P_ID, "nullable": True}, P_ID),
        ({"op": "attribute.create", "id": NEW, "entity_id": PEOPLE, "name": "x",
          "logical_type": "text"}, NEW),
        ({"op": "attribute.delete", "id": P_MAIL}, P_MAIL),
        ({"op": "key.set", "id": PK_P, "entity_id": PEOPLE, "kind": "primary",
          "name": "people_pkey", "members": [P_MAIL]}, PK_P),
        ({"op": "key.set", "id": PK_P, "entity_id": PEOPLE, "kind": "alternate",
          "name": "people_pkey", "members": [P_ID]}, PK_P),
        ({"op": "key.set", "id": NEW, "entity_id": PEOPLE, "kind": "alternate",
          "name": "ak", "members": [P_MAIL]}, NEW),
        ({"op": "key.delete", "id": PK_P}, PK_P),
        ({"op": "relationship.delete", "id": FK}, FK),
        ({"op": "relationship.update", "id": FK, "child_max": 1}, FK),
        ({"op": "relationship.create", "id": NEW, "name": "r", "parent_entity_id": TEAMS,
          "child_entity_id": PEOPLE}, NEW),
        ({"op": "entity.create", "id": NEW, "name": "forged", "source_ref": {"fqn": "a.b"}}, NEW),
    ],
)  # fmt: skip
def test_a_fact_of_the_source_is_refused(op, about):
    assert about in _refused(op)


def test_moving_a_column_is_refused():
    assert set(_refused({"op": "attribute.move", "id": P_TEAM, "ordinal": 0})) >= {P_TEAM, P_ID}


@pytest.mark.parametrize(
    "op",
    [
        {"op": "entity.update", "id": PEOPLE, "definition": "Who works here"},
        {"op": "attribute.update", "id": P_ID, "logical_type": "identifier", "definition": "d"},
        # The source did not say whether this column is nullable.
        {"op": "attribute.update", "id": P_MAIL, "nullable": False},
        # Names the catalog did not report, and a column order it left open.
        {"op": "key.set", "id": PK_P, "entity_id": PEOPLE, "kind": "primary", "name": "pk",
         "members": [P_ID]},
        {"op": "key.set", "id": PK_T, "entity_id": TEAMS, "kind": "alternate",
         "name": "teams_key", "members": [T_ORG, T_ID]},
        {"op": "relationship.update", "id": FK, "name": "works in", "parent_min": 0},
        # A table leaves whole, with its columns, keys and foreign keys.
        {"op": "entity.delete", "id": PEOPLE, "cascade": True},
        {"op": "entity.create", "id": MINE, "name": "proposed"},
    ],
)  # fmt: skip
def test_what_a_person_adds_about_it_is_allowed(op):
    assert _refused(op) == []


def test_a_hand_made_table_stays_free():
    start, _ = sm.apply_ops(
        _facts(),
        [
            {"op": "entity.create", "id": MINE, "name": "proposed"},
            {"op": "attribute.create", "id": NEW, "entity_id": MINE, "name": "a",
             "logical_type": "text"},
        ],
    )  # fmt: skip
    assert _refused({"op": "entity.update", "id": MINE, "name": "p2"}, start=start) == []
    assert _refused({"op": "attribute.delete", "id": NEW}, start=start) == []
    assert (
        _refused(
            {"op": "relationship.create", "id": FK[:-1] + "0", "name": "r",
             "parent_entity_id": PEOPLE, "child_entity_id": MINE},
            start=start,
        )
        == []
    )  # fmt: skip


def test_undoing_a_removed_table_puts_the_facts_back():
    before = _facts()
    after, _ = sm.apply_ops(before, [{"op": "entity.delete", "id": PEOPLE, "cascade": True}])
    assert _refused(*sm.inverse_ops(before, after), start=after) == []


def test_a_value_may_go_back_to_what_the_source_said():
    """A model edited before the facts were protected is not stuck."""
    drifted, _ = sm.apply_ops(
        _facts(), [{"op": "attribute.update", "id": P_ID, "native_type": "integer"}]
    )
    assert _refused({"op": "attribute.update", "id": P_ID, "native_type": "text"}, start=drifted)
    # The size it lost its reported type with stays; only the changed field is held to the fact.
    assert (
        _refused({"op": "attribute.update", "id": P_ID, "native_type": "bigint"}, start=drifted)
        == []
    )


def test_facts_in_reads_them_from_the_model_itself():
    state, _ = sm.apply_ops(
        _facts(),
        [
            {"op": "attribute.update", "id": P_MAIL, "nullable": False},
            {"op": "entity.create", "id": MINE, "name": "proposed"},
        ],
    )
    facts = observed.facts_in(state)
    assert set(facts.entities) == {PEOPLE, TEAMS}
    # Settled by a person, still open for the source.
    assert facts.attributes[P_MAIL].nullable_known is False
    assert facts.attributes[P_ID].nullable_known is True
    assert set(facts.relationships) == {FK}


def test_locked_names_the_records():
    exc = observed.locked([PEOPLE])
    assert (exc.status, exc.code) == (409, "DM_OBSERVED_LOCKED")
    assert exc.as_detail()["object_ids"] == [PEOPLE]
