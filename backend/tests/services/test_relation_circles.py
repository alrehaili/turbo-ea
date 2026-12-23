"""Finding circles in a set of links, without a database."""

from __future__ import annotations

import uuid

from app.services.relation_circles import groups_that_loop, way_round

A, B, C, D, E = (uuid.UUID(int=n) for n in range(1, 6))


def _links(*pairs):
    links: dict = {}
    for source, target in pairs:
        links.setdefault(source, {})[target] = "x"
    return links


def test_a_chain_and_a_diamond_are_not_circles():
    assert groups_that_loop(_links((A, B), (B, C), (A, C), (C, D))) == []


def test_a_group_holds_every_card_that_leads_back():
    links = _links((A, B), (B, C), (C, A), (C, B), (C, D), (E, A))
    assert groups_that_loop(links) == [{A, B, C}]


def test_two_circles_joined_one_way_stay_two():
    links = _links((A, B), (B, A), (B, C), (C, D), (D, C))
    assert sorted(groups_that_loop(links), key=min) == [{A, B}, {C, D}]


def test_a_card_linked_to_itself():
    links = _links((A, A), (A, B))
    assert groups_that_loop(links) == [{A}]
    assert way_round(links, {A}, A) == [A]


def test_a_long_circle_does_not_recurse():
    cards = [uuid.UUID(int=n) for n in range(1, 5001)]
    links = _links(*zip(cards, cards[1:] + cards[:1], strict=True))
    assert groups_that_loop(links) == [set(cards)]


def test_the_way_round_is_the_shortest_and_in_order():
    links = _links((A, B), (B, C), (C, D), (D, A), (C, A))
    assert way_round(links, {A, B, C, D}, A) == [A, B, C]
    assert way_round(links, {A, B, C, D}, D) == [D, A, B, C]
