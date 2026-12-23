"""Which standard decides one use of a technology, and what it says (GovOrg, FC05-11).

A **deployment** is one actual use: this asset, this product, this version, this
usage role. A **scope** says where a standard applies: a product or a product
category, and optionally a version range, a usage role, an environment and dates.

* Each standard speaks through its most specific scope that matches. A scope
  marked as an exclusion takes the use out of that standard.
* Between standards the most specific scope wins: a product before its category,
  then a version, a role, an environment. When two are equally specific the
  stricter answer counts.
* What a scope asks for but the deployment does not say (no version, no role, no
  environment) is *unknown*, never a match: the use is **not assessed**.
* A technology no scope covers is **not assessed**. A standard that prefers one
  language says nothing about another.
* A use in several environments is judged in each, and the worst answer counts.

Plain functions over plain data, without database access.

[FORK]
"""

from __future__ import annotations

import re
import uuid
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import date

COMPLIANT = "compliant"
NON_COMPLIANT = "non_compliant"
APPROVED_EXCEPTION = "approved_exception"
NOT_ASSESSED = "not_assessed"
NOT_APPLICABLE = "not_applicable"

#: GovOrg classification → what a use of the technology is without an exception.
#: "Restricted" means only by exception. The other two are no decision yet.
CLASSIFICATION_RESULT = {
    "approved": COMPLIANT,
    "preferred": COMPLIANT,
    "restricted": NON_COMPLIANT,
    "deprecated": NON_COMPLIANT,
    "prohibited": NON_COMPLIANT,
}

#: Worst first.
_ORDER = (NON_COMPLIANT, NOT_ASSESSED, APPROVED_EXCEPTION, COMPLIANT, NOT_APPLICABLE)

_VERSION = re.compile(r"^v?(\d+(?:\.\d+)*)$", re.IGNORECASE)
_LEADING = re.compile(r"^v?(\d+(?:\.\d+)*)", re.IGNORECASE)


@dataclass(frozen=True)
class Deployment:
    asset_id: uuid.UUID
    product_id: uuid.UUID
    category: str | None
    version: str | None
    role: str | None
    #: Empty when nobody recorded where it runs.
    environments: frozenset[str] = frozenset()


@dataclass(frozen=True)
class Scope:
    standard_id: uuid.UUID
    product_id: uuid.UUID | None = None
    category: str | None = None
    version_from: str | None = None
    version_to: str | None = None
    role: str | None = None
    environment: str | None = None
    valid_from: date | None = None
    valid_to: date | None = None
    excluded: bool = False

    def specificity(self) -> tuple[bool, bool, bool, bool]:
        return (
            self.product_id is not None,
            bool(self.version_from or self.version_to),
            self.role is not None,
            self.environment is not None,
        )


@dataclass(frozen=True)
class Waiver:
    """An approved exception that has not expired."""

    id: uuid.UUID
    standard_id: uuid.UUID
    asset_id: uuid.UUID
    product_id: uuid.UUID | None = None
    version: str | None = None
    role: str | None = None
    environment: str | None = None
    expires: date | None = None

    def covers(self, use: Deployment, environment: str | None) -> bool:
        return (
            self.asset_id == use.asset_id
            and self.product_id in (None, use.product_id)
            and (self.version is None or same_version(self.version, use.version))
            and self.role in (None, use.role)
            and self.environment in (None, environment)
        )


@dataclass(frozen=True)
class Verdict:
    result: str
    #: Why nothing was decided, for ``not_assessed``.
    reason: str | None = None
    standard_id: uuid.UUID | None = None
    waiver: Waiver | None = field(default=None, compare=False)


def parse_version(value: str | None) -> tuple[int, ...] | None:
    """``"17.0.2"`` → ``(17, 0, 2)``; ``None`` for anything that is not numbers."""
    match = _VERSION.match((value or "").strip())
    return tuple(int(part) for part in match.group(1).split(".")) if match else None


def same_version(a: str | None, b: str | None) -> bool:
    left, right = parse_version(a), parse_version(b)
    if left is not None and right is not None:
        width = max(len(left), len(right))
        return _padded(left, width) == _padded(right, width)
    return (a or "").strip().casefold() == (b or "").strip().casefold()


def _padded(version: tuple[int, ...], width: int) -> tuple[int, ...]:
    return version + (0,) * (width - len(version))


def _other_number(a: str | None, b: str | None) -> bool:
    """Whether both begin with a number and the numbers differ."""
    left, right = (_LEADING.match((v or "").strip()) for v in (a, b))
    if left is None or right is None:
        return False
    pairs = zip(left.group(1).split("."), right.group(1).split("."), strict=False)
    return any(int(x) != int(y) for x, y in pairs)


def version_in_range(value: str | None, low: str | None, high: str | None) -> bool | None:
    """``None`` when it cannot be told. The upper end includes everything below
    it in the numbering: "to 17" holds 17.0.9."""
    if not low and not high:
        return True
    if not (value or "").strip():
        return None
    if low and high and same_version(low, high) and same_version(value, low):
        return True
    version, lowest, highest = parse_version(value), parse_version(low), parse_version(high)
    if version is None or (low and lowest is None) or (high and highest is None):
        # A name such as "2019 R2" can only be compared as a whole. For a single
        # version another leading number is another version; "8u202" may be an 8.
        single = low if low and high and same_version(low, high) else None
        return False if single and _other_number(value, single) else None
    if lowest is not None:
        width = max(len(version), len(lowest))
        if _padded(version, width) < _padded(lowest, width):
            return False
    if highest is not None:
        width = max(len(version), len(highest))
        if _padded(version, width)[: len(highest)] > highest:
            return False
    return True


def match(
    scope: Scope, use: Deployment, environment: str | None, today: date
) -> tuple[bool | None, str | None]:
    """Whether the scope covers this use: yes, no, or unknown with the reason."""
    if scope.product_id is not None:
        if scope.product_id != use.product_id:
            return False, None
    elif scope.category is None or scope.category != use.category:
        return False, None
    if scope.valid_from and scope.valid_from > today:
        return False, None
    if scope.valid_to and scope.valid_to < today:
        return False, None
    checks = (
        (version_in_range(use.version, scope.version_from, scope.version_to), "version_unknown"),
        (_same(scope.role, use.role), "role_unknown"),
        (_same(scope.environment, environment), "environment_unknown"),
    )
    if any(result is False for result, _ in checks):
        return False, None
    unknown = next((reason for result, reason in checks if result is None), None)
    return (None, unknown) if unknown else (True, None)


def _same(wanted: str | None, actual: str | None) -> bool | None:
    if wanted is None:
        return True
    return None if actual is None else wanted == actual


def _judge_in(
    use: Deployment,
    environment: str | None,
    scopes: Iterable[Scope],
    status: Mapping[uuid.UUID, str],
    waivers: Sequence[Waiver],
    today: date,
) -> Verdict:
    spoken: dict[uuid.UUID, tuple[Scope, str | None]] = {}
    for scope in scopes:
        held, reason = match(scope, use, environment, today)
        if held is False:
            continue
        best = spoken.get(scope.standard_id)
        # Equally specific: an unknown one counts first, an exclusion last.
        rank = (scope.specificity(), reason is not None, not scope.excluded)
        if best is None or rank > (
            best[0].specificity(),
            best[1] is not None,
            not best[0].excluded,
        ):
            spoken[scope.standard_id] = (scope, reason)
    applying = {
        sid: found for sid, found in spoken.items() if found[1] is not None or not found[0].excluded
    }
    if not applying:
        return Verdict(NOT_APPLICABLE) if spoken else Verdict(NOT_ASSESSED, "no_standard")
    highest = max(scope.specificity() for scope, _ in applying.values())
    verdicts = [
        _by_standard(use, environment, sid, reason, status, waivers)
        for sid, (scope, reason) in applying.items()
        if scope.specificity() == highest
    ]
    return worst(verdicts)


def _by_standard(
    use: Deployment,
    environment: str | None,
    standard_id: uuid.UUID,
    unknown: str | None,
    status: Mapping[uuid.UUID, str],
    waivers: Sequence[Waiver],
) -> Verdict:
    if unknown is not None:
        return Verdict(NOT_ASSESSED, unknown, standard_id)
    result = CLASSIFICATION_RESULT.get(status.get(standard_id, ""))
    if result is None:
        return Verdict(NOT_ASSESSED, "not_decided", standard_id)
    if result == NON_COMPLIANT:
        for waiver in waivers:
            if waiver.standard_id == standard_id and waiver.covers(use, environment):
                return Verdict(APPROVED_EXCEPTION, None, standard_id, waiver)
    return Verdict(result, None, standard_id)


def worst(verdicts: Iterable[Verdict]) -> Verdict:
    return min(verdicts, key=lambda v: (_ORDER.index(v.result), str(v.standard_id or "")))


def judge(
    use: Deployment,
    scopes: Sequence[Scope],
    status: Mapping[uuid.UUID, str],
    waivers: Sequence[Waiver],
    today: date,
) -> Verdict:
    """The result of one deployment."""
    environments: list[str | None] = [*sorted(use.environments)] or [None]
    return worst(_judge_in(use, env, scopes, status, waivers, today) for env in environments)


@dataclass(frozen=True)
class Figures:
    """FC05-11 R03. Exceptions are part of what was assessed and never compliant."""

    counts: Mapping[str, int]

    @property
    def total(self) -> int:
        return sum(self.counts.values())

    @property
    def eligible(self) -> int:
        return self.total - self.counts[NOT_APPLICABLE]

    @property
    def assessed(self) -> int:
        return self.eligible - self.counts[NOT_ASSESSED]

    @property
    def compliance_pct(self) -> float | None:
        """``None`` when nothing was assessed: never zero, never green."""
        return _percent(self.counts[COMPLIANT], self.assessed)

    @property
    def coverage_pct(self) -> float | None:
        return _percent(self.assessed, self.eligible)


def _percent(part: int, whole: int) -> float | None:
    return round(part / whole * 100, 1) if whole else None


def figures(results: Iterable[str]) -> Figures:
    counts = dict.fromkeys(_ORDER, 0)
    for result in results:
        counts[result] += 1
    return Figures(counts)
