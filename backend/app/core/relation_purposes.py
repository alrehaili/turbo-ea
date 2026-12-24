"""What a relation type is for, in the order the card page lists the groups.

The frontend's ``lib/relationPurpose.ts`` mirrors this list, and the labels are
``relationPurpose.<key>`` in ``common.json``. A type without a purpose is shown
as before, ungrouped.
"""

from __future__ import annotations

RELATION_PURPOSES = (
    "ownership",
    "strategy",
    "service",
    "structure",
    "execution",
    "use",
    "data",
    "technology",
    "provider",
    "security",
    "change",
)
