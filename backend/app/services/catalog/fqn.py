"""OpenMetadata fully-qualified names.

Segments are joined by ``.``; a segment that itself contains a dot is wrapped
in double quotes (``svc."a.b".schema.table``). Splitting honours the quotes,
so a quoted dot never moves a table into another schema.
"""

from __future__ import annotations


def split(fqn: str) -> list[str]:
    """The segments of ``fqn`` with quotes removed. Raises ``ValueError`` if malformed."""
    if not isinstance(fqn, str) or not fqn:
        raise ValueError("empty FQN")
    parts: list[str] = []
    buf: list[str] = []
    quoted = False
    i = 0
    while i < len(fqn):
        ch = fqn[i]
        if ch == '"':
            quoted = not quoted
        elif ch == "." and not quoted:
            if not buf:
                raise ValueError("empty FQN segment")
            parts.append("".join(buf))
            buf = []
        else:
            buf.append(ch)
        i += 1
    if quoted or not buf:
        raise ValueError("malformed FQN")
    parts.append("".join(buf))
    return parts


def quote(segment: str) -> str:
    return f'"{segment}"' if "." in segment else segment


def join(segments: list[str]) -> str:
    return ".".join(quote(s) for s in segments)


def parent(fqn: str) -> str:
    """The FQN one level up (a column's table, a table's schema)."""
    segs = split(fqn)
    if len(segs) < 2:
        raise ValueError("no parent")
    return join(segs[:-1])


def last(fqn: str) -> str:
    return split(fqn)[-1]


def is_within(child_fqn: str, parent_fqn: str) -> bool:
    """True when ``child_fqn`` sits directly or deeper under ``parent_fqn``, by segments."""
    try:
        c, p = split(child_fqn), split(parent_fqn)
    except ValueError:
        return False
    return len(c) > len(p) and c[: len(p)] == p
