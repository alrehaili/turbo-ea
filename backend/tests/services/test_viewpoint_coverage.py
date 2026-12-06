"""Viewpoint data coverage, the pure half (fix plan Part 08)."""

from __future__ import annotations

from app.services.viewpoint_coverage import (
    COMPLETE,
    EMPTY,
    HIDDEN_TYPE,
    NOT_A_CARD_TYPE,
    NOT_MEASURABLE,
    PARTIAL,
    BlockState,
    block_states,
    data_state,
    summarise,
    viewpoint_entry,
)

TYPES = {"Application": False, "Interface": False, "ITComponent": True}


def test_blocks_are_classified_and_deduplicated_in_order():
    states = block_states(
        ["Application", "Vision", "ITComponent", "Interface", "Application", 7],
        TYPES,
        {"Application": 3},
    )
    assert states == [
        BlockState("Application", 3, None),
        BlockState("Vision", None, NOT_A_CARD_TYPE),
        BlockState("ITComponent", None, HIDDEN_TYPE),
        BlockState("Interface", 0, None),
    ]


def test_data_state_reads_only_counted_blocks():
    assert data_state(block_states(["Application"], TYPES, {"Application": 1})) == COMPLETE
    assert (
        data_state(block_states(["Application", "Interface"], TYPES, {"Application": 1})) == PARTIAL
    )
    assert data_state(block_states(["Application", "Interface"], TYPES, {})) == EMPTY
    # Excluded blocks never make a viewpoint complete — or count against it.
    assert data_state(block_states(["Vision", "ITComponent"], TYPES, {})) == NOT_MEASURABLE
    assert (
        data_state(block_states(["Application", "ITComponent"], TYPES, {"Application": 2}))
        == COMPLETE
    )
    assert data_state([]) == NOT_MEASURABLE


def test_entry_keeps_renderer_and_data_apart():
    states = block_states(["Application", "Interface", "Vision"], TYPES, {"Interface": 4})
    entry = viewpoint_entry("APP-01", "available", states)
    assert entry["renderer_available"] is True
    assert entry["data"] == PARTIAL
    assert entry["blocks_counted"] == 2
    assert entry["blocks_with_cards"] == 1
    assert entry["blocks"][2] == {"key": "Vision", "cards": None, "excluded": NOT_A_CARD_TYPE}
    assert viewpoint_entry("X", "done", [])["renderer_available"] is True
    assert viewpoint_entry("X", "partial", [])["renderer_available"] is False
    assert viewpoint_entry("X", "missing", [])["renderer_available"] is False


def test_summary_keeps_each_denominator():
    entries = [
        viewpoint_entry("A", "available", block_states(["Application"], TYPES, {"Application": 1})),
        viewpoint_entry("B", "available", block_states(["Interface"], TYPES, {})),
        viewpoint_entry("C", "missing", block_states(["Vision"], TYPES, {})),
    ]
    assert summarise(entries) == {
        "viewpoints": 3,
        "renderer_available": 2,
        "data": {COMPLETE: 1, PARTIAL: 0, EMPTY: 1, NOT_MEASURABLE: 1},
        "measurable": 2,
    }
