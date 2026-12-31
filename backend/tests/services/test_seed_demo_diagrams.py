"""The demo diagrams' lines must name shapes DrawIO can find.

DrawIO reads a shape's id from the ``<object>`` wrapper. An id on the inner
``<mxCell>`` is ignored, the shape is renumbered, and every line that names it
disappears from the viewer and the editor.
"""

import xml.etree.ElementTree as ET

import pytest

from app.services.seed_demo_extras import DIAGRAM_DEFS, _make_cell, _make_edge, _wrap_xml


def _demo_xml(diagram: dict) -> str:
    """The file the seed writes when every card the diagram names exists."""
    cells = "".join(
        _make_cell(f"c{i}", name, f"card-{i}", card_type, x, y, color=color)
        for i, (name, card_type, color, x, y) in enumerate(diagram["card_refs"])
    )
    lines = "".join(
        _make_edge(eid, f"c{s}", f"c{t}", label) for eid, s, t, label in diagram["edges"]
    )
    return _wrap_xml(cells + lines)


@pytest.mark.parametrize("diagram", DIAGRAM_DEFS, ids=lambda d: d["name"])
def test_every_line_joins_two_shapes_drawio_can_find(diagram):
    root = ET.fromstring(_demo_xml(diagram)).find("root")
    wrappers = root.findall("object")
    shape_ids = {w.get("id") for w in wrappers}
    assert None not in shape_ids
    assert len(shape_ids) == len(diagram["card_refs"])
    # Two ids for one shape would leave it open which one DrawIO goes by.
    assert all(w.find("mxCell").get("id") is None for w in wrappers)

    edges = [c for c in root.findall("mxCell") if c.get("edge") == "1"]
    assert len(edges) == len(diagram["edges"]) > 0
    for edge in edges:
        assert edge.get("source") in shape_ids
        assert edge.get("target") in shape_ids
