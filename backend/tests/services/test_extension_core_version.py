"""[FORK] Extension compatibility is judged by the upstream release, not VERSION.

The boot loader's side is ``test_sample_local_extension.py``, whose sample needs a
release above the fork's own number.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

from app.config import APP_VERSION, EXTENSION_CORE_VERSION
from app.services.extensions import bundle
from app.services.extensions import community_catalog as cat
from app.services.update_check import version_tuple
from tests.teax_helpers import build_teax, make_keypair, trust_community_key

REPO_ROOT = Path(__file__).resolve().parents[3]
MERGED = re.compile(r"Merged upstream Turbo EA v[\d.]+ → v(\d+\.\d+\.\d+)")


def _between() -> str:
    """A release upstream has and the fork's own number has not reached."""
    major, minor, _patch = version_tuple(EXTENSION_CORE_VERSION)
    return f"{major}.{minor - 1}.0"


def _pack(tmp_path, monkeypatch, core: dict) -> Path:
    private, public_key = make_keypair()
    trust_community_key(monkeypatch, public_key)
    path = tmp_path / "pack.teax"
    path.write_bytes(
        build_teax(
            private,
            key="community-alice--pack",
            core=core,
            files={"content/pack.json": json.dumps({}).encode()},
        )
    )
    return path


def test_it_is_the_release_of_the_newest_upstream_merge():
    changelog = (REPO_ROOT / "CHANGELOG.md").read_text(encoding="utf-8")
    assert MERGED.search(changelog).group(1) == EXTENSION_CORE_VERSION


def test_a_bundle_needing_a_release_the_fork_contains_is_accepted(tmp_path, monkeypatch):
    needed = _between()
    assert version_tuple(needed) > version_tuple(APP_VERSION)
    path = _pack(tmp_path, monkeypatch, {"min": needed})
    assert bundle.read_bundle(path).manifest["core"]["min"] == needed
    with path.open("rb") as fh:
        assert bundle.read_bundle_fileobj(fh)["core"]["min"] == needed


def test_a_bundle_needing_a_newer_release_is_still_refused(tmp_path, monkeypatch):
    path = _pack(tmp_path, monkeypatch, {"min": "2.999.0"})
    with pytest.raises(bundle.BundleError, match=re.escape(f"runs {EXTENSION_CORE_VERSION}")):
        bundle.read_bundle(path)


def test_the_upper_bound_is_an_upstream_number_too(tmp_path, monkeypatch):
    path = _pack(tmp_path, monkeypatch, {"min": "2.0.0", "max_exclusive": _between()})
    with pytest.raises(bundle.BundleError, match="supports Turbo EA <"):
        bundle.read_bundle(path)


def test_the_community_catalogue_offers_what_the_fork_contains():
    assert cat._compatible(_between()) is True
    assert cat._compatible("2.999.0") is False
