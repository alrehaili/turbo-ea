"""Pure helpers of the shared graph policy (``services/graph_scope.py``)."""

from __future__ import annotations

import uuid
from types import SimpleNamespace

from app.services.graph_scope import hidden_neighbour_counts, hidden_neighbour_ids


def rel(source, target):
    return SimpleNamespace(source_id=source, target_id=target)


A, B = str(uuid.uuid4()), str(uuid.uuid4())
H1, H2 = str(uuid.uuid4()), str(uuid.uuid4())
OTHER = str(uuid.uuid4())


class TestHiddenNeighbourIds:
    def test_either_direction_counts(self):
        rels = [rel(A, H1), rel(H2, A)]
        assert hidden_neighbour_ids(rels, [A], [H1, H2]) == {H1, H2}

    def test_only_neighbours_of_shown_cards(self):
        # OTHER is neither shown nor hidden; a hidden card next to it is not counted.
        rels = [rel(OTHER, H1)]
        assert hidden_neighbour_ids(rels, [A], [H1]) == set()

    def test_two_shown_or_two_hidden_cards_are_not_a_hidden_neighbour(self):
        rels = [rel(A, B), rel(H1, H2)]
        assert hidden_neighbour_ids(rels, [A, B], [H1, H2]) == set()

    def test_uuid_and_text_ids_compare_equal(self):
        rels = [rel(uuid.UUID(A), uuid.UUID(H1))]
        assert hidden_neighbour_ids(rels, [A], [uuid.UUID(H1)]) == {H1}


class TestHiddenNeighbourCounts:
    def test_counts_distinct_hidden_cards_per_shown_card(self):
        # Two relations to the same hidden card count once.
        rels = [rel(A, H1), rel(H1, A), rel(A, H2), rel(B, H2)]
        assert hidden_neighbour_counts(rels, [A, B], [H1, H2]) == {A: 2, B: 1}

    def test_cards_without_hidden_neighbours_are_absent(self):
        rels = [rel(A, B)]
        assert hidden_neighbour_counts(rels, [A, B], [H1]) == {}

    def test_reverse_direction_and_uuid_ids(self):
        rels = [rel(uuid.UUID(H1), uuid.UUID(A))]
        assert hidden_neighbour_counts(rels, [uuid.UUID(A)], [H1]) == {A: 1}
