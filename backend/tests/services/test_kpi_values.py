"""One reader for the values of a KPI: missing is never zero (F01)."""

from __future__ import annotations

import pytest

from app.models.card import Card
from app.services import kpi_values, semantics


@pytest.fixture
def govorg():
    semantics.use_profile(semantics.GOVORG)
    yield
    semantics.use_profile(None)


def _kpi(**attributes) -> Card:
    return Card(type="KPI", name="KPI", attributes=attributes)


def _progress(**attributes) -> float | None:
    return kpi_values.progress(kpi_values.read(_kpi(**attributes)))


def test_the_govorg_fields(govorg):
    found = kpi_values.read(
        _kpi(
            baselineValue=65,
            actualValue=75,
            targetValue=95,
            measurementUnit="percentage",
            polarity="ascending",
            lastMeasuredDate="2026-11-30",
        )
    )
    assert (found["baseline"], found["actual"], found["target"]) == (65, 75, 95)
    assert (found["unit"], found["direction"]) == ("percentage", kpi_values.HIGHER)
    assert (found["measured_on"], found["target_on"]) == ("2026-11-30", None)
    assert kpi_values.progress(found) == 33.3


def test_the_standard_fields():
    found = kpi_values.read(_kpi(currentValue="4", unit="days", direction="lowerIsBetter"))
    assert (found["actual"], found["unit"], found["direction"]) == (4, "days", kpi_values.LOWER)
    assert kpi_values.read(_kpi(actualValue=4))["actual"] is None


@pytest.mark.parametrize("value", [None, "", "n/a", True, False, float("nan"), [1]])
def test_what_is_not_a_number_is_missing(value):
    assert kpi_values.number(value) is None


def test_zero_is_a_value(govorg):
    assert kpi_values.number(0) == 0
    assert _progress(baselineValue=0, actualValue=0, targetValue=10) == 0
    assert _progress(baselineValue=10, actualValue=0, targetValue=0) == 100
    assert _progress(baselineValue=0, targetValue=10) is None
    assert _progress(actualValue=5, targetValue=10) is None
    assert _progress(baselineValue=0, actualValue=5) is None


def test_progress_follows_the_direction(govorg):
    down = {"baselineValue": 20, "targetValue": 10}
    assert _progress(**down, actualValue=15, polarity="descending") == 50
    assert _progress(**down, actualValue=25, polarity="descending") == -50
    assert _progress(**down, actualValue=5, polarity="descending") == 150
    # A target against the direction of the KPI measures nothing.
    assert _progress(**down, actualValue=15, polarity="ascending") is None
    up = {"baselineValue": 10, "targetValue": 20, "actualValue": 15}
    assert _progress(**up, polarity="descending") is None
    assert _progress(**up, polarity="ascending") == _progress(**up) == 50
    assert _progress(baselineValue=5, targetValue=5, actualValue=5) is None
