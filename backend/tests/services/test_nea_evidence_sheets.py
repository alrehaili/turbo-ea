"""The evidence sheets say "not available" for a fact nobody can record."""

from __future__ import annotations

import uuid
from types import SimpleNamespace

from openpyxl import Workbook

from app.services import nea_evidence as evidence


def _card(name: str, type_: str = "BusinessCapability", **attributes):
    return SimpleNamespace(id=uuid.uuid4(), name=name, type=type_, attributes=attributes)


def _rows(wb: Workbook, sheet: str) -> list[tuple]:
    return [tuple(c for c in r if c is not None) for r in wb[sheet].iter_rows(values_only=True)]


def test_without_a_source_the_coverage_is_not_available():
    wb = Workbook()
    data = {"cards": [_card("Licensing")], "fields": {"BusinessCapability": {"maturity": "M"}}}
    assert evidence._sheet_brm(wb, data) == (1, None)
    assert ("Coverage", evidence.NOT_AVAILABLE) in _rows(wb, "BRM Coverage")


def test_mappings_of_the_published_model_count():
    mapped, coded, wrong, bare = (
        _card("mapped"),
        _card("coded", brmCode="B1", brmLevel="area"),
        _card("wrong", brmCode="ZZ"),
        _card("bare"),
    )
    data = {
        "cards": [mapped, coded, wrong, bare],
        "fields": {"BusinessCapability": {"brmCode": "Code", "brmLevel": "Level"}},
        "business_model": {
            "name": "Sample",
            "version": "1.0",
            "items": {"B1": "Citizen services", "B2": "Shared"},
            "mappings": {mapped.id: [("B2", "Shared")]},
        },
    }
    wb = Workbook()
    assert evidence._sheet_brm(wb, data) == (4, 50.0)
    rows = _rows(wb, "BRM Coverage")
    assert ("mapped", "B2", "Shared", "Reference model mapping", "") in rows
    assert ("coded", "B1", "Citizen services", "Code on the card", "area") in rows
    assert any(r[0] == "wrong" and "Code not in the published model" in r for r in rows)
    assert ("Mapped / total", "2 / 4") in rows


def test_a_code_counts_while_no_model_is_published():
    data = {
        "cards": [_card("a", brmCode="B1"), _card("b")],
        "fields": {"BusinessCapability": {"brmCode": "Code"}},
    }
    assert evidence._sheet_brm(Workbook(), data) == (2, 50.0)


def test_shared_services_read_the_fact_the_metamodel_has():
    app = _card("Portal", "Application", ownershipScope="shared", sharedService=True)
    other = _card("HR", "Application", ownershipScope="internal")
    data = {
        "cards": [app, other],
        "fields": {"Application": {"ownershipScope": "Ownership Scope"}, "GovService": {}},
    }
    wb = Workbook()
    assert evidence._sheet_shared_services(wb, data) == 1
    rows = _rows(wb, "Shared Services")
    assert ("Portal", "Application", "Yes", "Ownership Scope") in rows
    assert ("Not recorded in this metamodel for: GovService",) in rows


def test_shared_services_without_a_fact_are_not_available():
    wb = Workbook()
    assert evidence._sheet_shared_services(wb, {"cards": [], "fields": {}}) is None
    assert ("Shared-service candidates", evidence.NOT_AVAILABLE) in _rows(wb, "Shared Services")
    assert evidence._shown(None) == evidence.NOT_AVAILABLE
    assert evidence._shown(0) == 0
