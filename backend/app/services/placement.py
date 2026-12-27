"""Where contained assets stand, each listed once per site.

An asset may be recorded under its site directly, under a cluster and under a
host at the same time. That is one asset in one site, so the site lists it once,
at its most specific place, and names any other container it also belongs to.
"""

from __future__ import annotations

from collections.abc import Hashable, Iterator, Mapping, Sequence
from dataclasses import dataclass


@dataclass(frozen=True)
class Placed[K: Hashable]:
    node: K
    #: 1 for what stands directly in the site.
    depth: int
    #: Other recorded containers in the site that are not above this place.
    also_in: tuple[K, ...] = ()


def _outside_in[K: Hashable](root: K, children: Mapping[K, Sequence[K]]) -> list[K]:
    """What ``root`` reaches, every container before its contents. A circle is
    entered once, so the walk always ends."""
    done: list[K] = []
    seen = {root}
    stack: list[tuple[K, Iterator[K]]] = [(root, iter(children.get(root, ())))]
    while stack:
        node, rest = stack[-1]
        for child in rest:
            if child not in seen:
                seen.add(child)
                stack.append((child, iter(children.get(child, ()))))
                break
        else:
            stack.pop()
            done.append(node)
    return done[::-1]


def place[K: Hashable](root: K, children: Mapping[K, Sequence[K]]) -> list[Placed[K]]:
    """The contents of ``root``, depth first and in the order of ``children``."""
    children = {node: list(dict.fromkeys(held)) for node, held in children.items()}
    order = _outside_in(root, children)
    position = {node: index for index, node in enumerate(order)}
    held_by: dict[K, list[K]] = {}
    for node in order:
        for child in children.get(node, ()):
            # The link that closes a circle points back at an earlier card.
            if position[child] > position[node]:
                held_by.setdefault(child, []).append(node)
    depth, parent = {root: 0}, {}
    for node in order[1:]:
        # On a tie the container listed first, which the walk reaches last.
        parent[node] = max(reversed(held_by[node]), key=lambda p: depth[p])
        depth[node] = depth[parent[node]] + 1
    below: dict[K, list[K]] = {}
    for node in order:
        for child in children.get(node, ()):
            if parent.get(child) == node:
                below.setdefault(node, []).append(child)

    out: list[Placed[K]] = []
    waiting = list(reversed(below.get(root, [])))
    while waiting:
        node = waiting.pop()
        above, at = {root}, node
        while at != root:
            at = parent[at]
            above.add(at)
        also = tuple(p for p in held_by[node] if p not in above)
        out.append(Placed(node, depth[node], also))
        waiting.extend(reversed(below.get(node, [])))
    return out
