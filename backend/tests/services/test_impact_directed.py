"""Directed impact follows each relation type's ``impact_propagation`` (fix plan Part 03)."""

from __future__ import annotations

import pytest

from app.services.card_read_scope import CardReadScope
from app.services.impact_semantics import (
    BOTH,
    DEFAULT_PROPAGATION,
    NONE,
    PROPAGATION_VALUES,
    SOURCE_TO_TARGET,
    TARGET_TO_SOURCE,
    propagates,
)
from app.services.impact_service import gather_impact
from tests.conftest import (
    create_card,
    create_card_type,
    create_relation,
    create_relation_type,
    create_role,
    create_user,
)


class TestPropagates:
    @pytest.mark.parametrize(
        ("value", "from_source", "expected"),
        [
            (SOURCE_TO_TARGET, True, True),
            (SOURCE_TO_TARGET, False, False),
            (TARGET_TO_SOURCE, True, False),
            (TARGET_TO_SOURCE, False, True),
            (BOTH, True, True),
            (BOTH, False, True),
            (NONE, True, False),
            (NONE, False, False),
            (None, True, None),
            (None, False, None),
            ("sideways", True, None),
        ],
    )
    def test_direction_table(self, value, from_source, expected):
        assert propagates(value, from_source=from_source) is expected

    def test_defaults_use_only_known_values(self):
        assert set(DEFAULT_PROPAGATION.values()) <= set(PROPAGATION_VALUES)


async def _rt(db, key, src, tgt, propagation):
    rt = await create_relation_type(db, key=key, source_type_key=src, target_type_key=tgt)
    rt.impact_propagation = propagation
    return rt


@pytest.fixture
async def graph(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    admin = await create_user(db, email="admin@test.com", role="admin")
    for key in ("Application", "ITComponent", "BusinessCapability", "Organization", "Interface"):
        await create_card_type(db, key=key, label=key)
    await _rt(db, "relAppToITC", "Application", "ITComponent", TARGET_TO_SOURCE)
    await _rt(db, "relAppToBC", "Application", "BusinessCapability", SOURCE_TO_TARGET)
    await _rt(db, "relOrgToApp", "Organization", "Application", NONE)
    await _rt(db, "relAppToInterface", "Application", "Interface", None)
    await _rt(db, "relAppToApp", "Application", "Application", BOTH)

    app = await create_card(db, name="App")
    itc = await create_card(db, card_type="ITComponent", name="Server")
    bc = await create_card(db, card_type="BusinessCapability", name="Payments")
    org = await create_card(db, card_type="Organization", name="Finance")
    iface = await create_card(db, card_type="Interface", name="API")
    peer = await create_card(db, name="Peer")
    await create_relation(db, type_key="relAppToITC", source_id=app.id, target_id=itc.id)
    await create_relation(db, type_key="relAppToBC", source_id=app.id, target_id=bc.id)
    await create_relation(db, type_key="relOrgToApp", source_id=org.id, target_id=app.id)
    await create_relation(db, type_key="relAppToInterface", source_id=app.id, target_id=iface.id)
    # A cycle: App <-> Peer both ways.
    await create_relation(db, type_key="relAppToApp", source_id=app.id, target_id=peer.id)
    await create_relation(db, type_key="relAppToApp", source_id=peer.id, target_id=app.id)
    await db.flush()
    scope = await CardReadScope.load(db, admin)
    return {"scope": scope, "app": app, "itc": itc, "bc": bc, "org": org, "peer": peer}


def _names(result: dict) -> set[str]:
    return {c["name"] for layer in result["by_layer"] for c in layer["cards"]}


async def test_directed_walk_honours_direction(db, graph):
    result = await gather_impact(
        db, graph["app"].id, depth=3, mode="directed", read_scope=graph["scope"]
    )
    # The capability it serves and the peer (both ways, visited once despite
    # the cycle) are affected; the server it runs on, the owning organisation
    # (context only) and the unassessed interface are not.
    assert _names(result) == {"Payments", "Peer"}
    assert result["summary"]["total_affected"] == 2
    scope = result["scope"]
    assert scope["meaning"] == "assessed_dependency_impact"
    assert scope["relations_non_propagating"] == 2  # relOrgToApp + relAppToITC
    assert scope["relations_unassessed"] == 1


async def test_directed_walk_from_the_dependency(db, graph):
    result = await gather_impact(
        db, graph["itc"].id, depth=1, mode="directed", read_scope=graph["scope"]
    )
    assert _names(result) == {"App"}


async def test_connected_mode_is_unchanged(db, graph):
    result = await gather_impact(db, graph["app"].id, depth=1, read_scope=graph["scope"])
    assert _names(result) == {"Server", "Payments", "Finance", "API", "Peer"}
    assert result["scope"]["meaning"] == "connected_context"
    assert result["scope"]["relations_unassessed"] is None
    assert result["scope"]["relations_non_propagating"] is None


async def test_replace_states_successor_not_assessed(db, graph):
    result = await gather_impact(
        db, graph["app"].id, change_type="replace", mode="directed", read_scope=graph["scope"]
    )
    assert "successor_not_assessed" in result["scope"]["limitations"]
    modify = await gather_impact(db, graph["app"].id, mode="directed", read_scope=graph["scope"])
    assert "successor_not_assessed" not in modify["scope"]["limitations"]


async def test_unknown_mode_is_rejected(db, graph):
    with pytest.raises(ValueError):
        await gather_impact(db, graph["app"].id, mode="sideways", read_scope=graph["scope"])
