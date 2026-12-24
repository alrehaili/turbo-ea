"""An application needs its owners unless it is recorded as external (FC06, REL-159/160)."""

from __future__ import annotations

import pytest

from app.services import approval_rules


@pytest.mark.parametrize(
    ("scope", "asked"), [(None, True), ("internal", True), ("shared", True), ("external", False)]
)
async def test_only_a_recorded_external_application_needs_no_owner(ws, scope, asked):
    attributes = {"ownershipScope": scope} if scope else {}
    card = await ws.card("Application", "Any application", attributes)
    _, relations = await approval_rules.missing(ws.db, card)
    owners = {ws.rel["REL-159"], ws.rel["REL-160"]}
    assert {r["key"] for r in relations} & owners == (owners if asked else set())
