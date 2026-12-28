"""No second value per language for what people enter (GD-50) — [FORK].

The interface and the metamodel stay bilingual; repository content does not.
"""

from __future__ import annotations

import importlib.util
import json
import re
from pathlib import Path

import pytest
import sqlalchemy as sa
from pydantic import ValidationError

import app.models  # noqa: F401  (registers every table)
from app.models.base import Base
from app.schemas.single_value import (
    RETIRED_FIELDS,
    SingleValueContent,
    retired_field_message,
    retired_text_problem,
)
from app.services.workspace_io.sections import ENTITY_SECTIONS

MIGRATION = (
    Path(__file__).resolve().parents[2] / "alembic" / "versions" / "1211_single_value_content.py"
)
# Labels of the application itself, which stay bilingual.
BILINGUAL = {
    f"viewpoint_definitions.{part}_{lang}"
    for part in ("name", "description")
    for lang in ("ar", "en")
}


def _migration():
    spec = importlib.util.spec_from_file_location("mig1211", MIGRATION)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_no_table_gets_a_column_per_language():
    found = {
        f"{table.name}.{column.name}"
        for table in Base.metadata.tables.values()
        for column in table.columns
        if column.name.endswith(("_ar", "_en"))
    }
    assert found - BILINGUAL == set(), "enter the text once, in any language (GD-50)"


def test_cards_hold_no_translations():
    assert "translations" not in Base.metadata.tables["cards"].columns


@pytest.mark.parametrize("field", sorted(RETIRED_FIELDS))
def test_each_retired_field_is_refused_and_says_where_the_text_goes(field):
    for value in ("x", "", None):
        with pytest.raises(ValidationError) as raised:
            SingleValueContent.model_validate({field: value})
        assert f"Enter the text in {RETIRED_FIELDS[field]}, in any language." in str(raised.value)
    SingleValueContent.model_validate({"name": "نظام CRM"})


@pytest.mark.parametrize(
    ("row", "field"),
    [
        ({"name": "M"}, None),
        ({"name": "M", "name_ar": "", "narrative": ""}, None),
        ({"name": "M", "name_ar": "نموذج"}, "name_ar"),
        ({"name": "M", "narrative": {"panels": [{"title": "T", "title_ar": ""}]}}, None),
        ({"name": "M", "narrative": {"panels": [{"text": "a"}, {"text_ar": "ب"}]}}, "text_ar"),
        ({"name": "M", "narrative": json.dumps({"panels": [{"items_ar": ["ب"]}]})}, "items_ar"),
    ],
)
def test_a_transfer_row_with_a_second_text_is_refused(row, field):
    expected = field and f"'M': {retired_field_message(field)}"
    assert retired_text_problem(row) == expected


def test_a_refused_reference_model_takes_its_rows_along():
    """Every FK to a sheet that can refuse a row is resolved through it."""
    sections = {s.sheet: s for s in ENTITY_SECTIONS}
    sheet_of = {"reference_models": "ReferenceModels", "reference_model_items": None}
    sheet_of["reference_model_items"] = "ReferenceModelItems"
    for sheet in sheet_of.values():
        assert sections[sheet].refuse_row is retired_text_problem
    for section in sections.values():
        needed = {
            (key.parent.name, sheet_of[key.column.table.name])
            for key in section.model.__table__.foreign_keys
            if key.column.table.name in sheet_of
        }
        assert needed <= set(section.parent_columns), section.sheet


def test_a_row_that_must_name_something_says_so():
    """A CHECK that wants one of several columns, a card FK among them, fails the
    whole import once that card is refused, unless the section names the columns."""
    one_of = re.compile(r"\(?(\w+) IS (NOT )?NULL\)? (?:OR|<>) \(?(\w+) IS (NOT )?NULL\)?")
    found = {}
    for section in ENTITY_SECTIONS:
        table = section.model.__table__
        for check in table.constraints:
            if not isinstance(check, sa.CheckConstraint):
                continue
            match = one_of.fullmatch(str(check.sqltext))
            if match and {match[1], match[3]} & set(section.card_fk_columns):
                found[section.sheet] = {match[1], match[3]}
    assert set(found) == {"AdmWorkspaces", "StandardApplicability", "KpiMeasurements"}
    declared = {s.sheet: set(s.needs_one_of) for s in ENTITY_SECTIONS if s.needs_one_of}
    assert declared == found


def test_the_migration_drops_the_second_values_and_nothing_else(monkeypatch):
    mig = _migration()
    assert (mig.revision, mig.down_revision) == ("1211", "1210")
    source = MIGRATION.read_text(encoding="utf-8")
    assert "from app" not in source and "import app" not in source

    dropped: list[tuple[str, str]] = []

    class Bind:
        def execute(self, _statement):
            return self

        def all(self):
            return []

    monkeypatch.setattr(mig.op, "get_bind", Bind)
    monkeypatch.setattr(mig.op, "drop_column", lambda table, name: dropped.append((table, name)))
    mig.upgrade()
    assert dropped == [
        ("reference_model_items", "name_ar"),
        ("reference_models", "name_ar"),
        ("cards", "translations"),
    ]
    added: dict[tuple[str, str], sa.Column] = {}
    monkeypatch.setattr(
        mig.op, "add_column", lambda table, col: added.update({(table, col.name): col})
    )
    mig.downgrade()
    assert set(added) == set(dropped)
    assert all(column.nullable for column in added.values())


def test_the_migration_keeps_the_rest_of_a_narrative():
    panel = {"id": "p", "title": "T", "text": "a", "items": ["b"], "kind": "text"}
    second = {"title_ar": "ت", "text_ar": "ا", "items_ar": ["ب"]}
    held = {"panels": [{**panel, **second}], "layout": "wide"}
    assert _migration().single_value(held) == {"panels": [panel], "layout": "wide"}
    assert _migration().single_value({}) == {"panels": []}
