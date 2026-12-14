"""Every finding code a catalog graph can carry has text in the explorer.

The explorer renders ``dataModels.catalog.finding.<code>`` for each finding the
backend sends. A code without that key shows the raw key on screen, which is
how eight of them reached the page before this test existed.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[2]
REPO = BACKEND.parent
SOURCES = [
    BACKEND / "app/services/catalog/projection.py",
    BACKEND / "app/services/catalog/openmetadata/adapter.py",
]
_CODE = re.compile(r'"(SRC_[A-Z_]+)"')


def emitted_codes() -> set[str]:
    codes: set[str] = set()
    for path in SOURCES:
        codes |= set(_CODE.findall(path.read_text(encoding="utf-8")))
    return codes


def finding_texts(locale: str) -> dict[str, str]:
    path = REPO / f"frontend/src/i18n/locales/{locale}/diagrams.json"
    return json.loads(path.read_text(encoding="utf-8"))["dataModels"]["catalog"]["finding"]


def test_the_scan_finds_the_codes():
    codes = emitted_codes()
    assert "SRC_NULLABILITY_UNKNOWN" in codes
    assert "SRC_FK_DUPLICATE" in codes
    assert len(codes) >= 13


@pytest.mark.parametrize("locale", ["en", "ar"])
def test_every_emitted_finding_has_text(locale):
    missing = sorted(emitted_codes() - set(finding_texts(locale)))
    assert missing == [], f"{locale}: no finding text for {missing}"


@pytest.mark.parametrize("locale", ["en", "ar"])
def test_no_finding_text_without_a_code(locale):
    orphans = sorted(set(finding_texts(locale)) - emitted_codes())
    assert orphans == [], f"{locale}: finding text no code uses: {orphans}"
