"""Where contained assets stand: each once per site, whatever is recorded."""

from __future__ import annotations

from app.services.placement import Placed, place


def _shown(children, root="dc"):
    return [(p.node, p.depth) for p in place(root, children)]


def test_an_asset_recorded_at_every_level_is_listed_once_at_the_deepest():
    children = {
        "dc": ["cluster", "host", "vm"],
        "cluster": ["host", "vm"],
        "host": ["vm"],
    }
    assert _shown(children) == [("cluster", 1), ("host", 2), ("vm", 3)]
    # Its cluster and its site are above it: nothing else to tell.
    assert all(p.also_in == () for p in place("dc", children))


def test_an_asset_shared_by_two_containers_names_the_other_one():
    children = {"dc": ["a", "b"], "a": ["vm"], "b": ["vm"]}
    assert place("dc", children) == [
        Placed("a", 1),
        Placed("vm", 2, ("b",)),
        Placed("b", 1),
    ]


def test_a_circle_ends_and_loses_nothing():
    children = {"dc": ["a"], "a": ["b"], "b": ["c", "a"], "c": ["a", "dc"]}
    assert _shown(children) == [("a", 1), ("b", 2), ("c", 3)]
    assert _shown({"dc": ["dc", "a"], "a": ["a"]}) == [("a", 1)]


def test_what_the_site_does_not_reach_is_not_in_it():
    assert _shown({"dc": ["a"], "elsewhere": ["b"]}) == [("a", 1)]
    assert _shown({}) == []


def test_a_link_recorded_twice_is_one_place():
    assert _shown({"dc": ["a", "a"], "a": ["b", "b"]}) == [("a", 1), ("b", 2)]
