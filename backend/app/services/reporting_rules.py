"""The GovOrg reporting rules an organization has to ratify. [FORK]

Four figures rest on a rule nobody has approved yet. Rules 1 and 2 have a proposed
reading, so their figures are shown and say that the rule is proposed. Rules 3 and 4
need a threshold that is not recorded anywhere: until an administrator enters one,
the figure is not available. No threshold is ever assumed here.
"""

from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.app_settings import AppSettings

SETTING = "govorgReportingRules"

#: Lowest to highest. ``strategicImportance`` of a capability and the level of a risk.
SEVERITY = ("low", "medium", "high", "critical")

DEFAULTS: dict[str, Any] = {
    # 1: the highest automation level that still makes a digitalization candidate.
    "candidate_max_level": 1,
    "candidate_ratified": False,
    # 2: the mandatory gate is the start of the project.
    "gate_ratified": False,
    # 3: an open gap of a capability of at least this strategic importance.
    "gap_min_importance": None,
    # 4: an expired, unresolved exception with an open risk of at least this level.
    "exception_min_risk": None,
}


def from_general(general: dict[str, Any] | None) -> dict[str, Any]:
    stored = (general or {}).get(SETTING)
    held = stored if isinstance(stored, dict) else {}
    return {key: held.get(key, default) for key, default in DEFAULTS.items()}


async def load(db: AsyncSession) -> dict[str, Any]:
    rows = await db.execute(select(AppSettings.general_settings).where(AppSettings.id == "default"))
    return from_general(rows.scalar_one_or_none())


def reaches(value: str | None, minimum: str) -> bool:
    """An unrecorded value reaches no threshold; it is counted apart as unknown."""
    return value in SEVERITY and SEVERITY.index(value) >= SEVERITY.index(minimum)
