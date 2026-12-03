"""The source-built Docker deployment runs on plain Docker; Coolify has its own copy.

``deploy/docker/compose.yml`` is what someone installing on a plain Docker host
uses, so it must not depend on anything a platform creates: an external
``coolify`` network there stops ``docker compose up`` on every host without
Coolify. Coolify reads a single Compose file, so ``compose.coolify.yml`` is a
full copy with two differences: that network, and build contexts of ``.``.
Coolify resolves a context from its base directory (the repository root), while
plain Compose resolves it from the first ``-f`` file's folder, ``deploy/docker``,
hence ``../..`` there. These tests keep the two files from drifting: any other
difference means one deployment silently lost a change.

Compared as text so the check needs no YAML library.
"""

from __future__ import annotations

from pathlib import Path

_DEPLOY = Path(__file__).resolve().parents[3] / "deploy" / "docker"
_BASE = _DEPLOY / "compose.yml"
_COOLIFY = _DEPLOY / "compose.coolify.yml"

_BACKEND_NETWORKS = "    networks:\n      - application\n    deploy:\n"
_BACKEND_NETWORKS_COOLIFY = "    networks:\n      - application\n      - coolify\n    deploy:\n"
_NETWORKS = "networks:\n  application:\n"
_NETWORKS_COOLIFY = "networks:\n  application:\n  coolify:\n    external: true\n    name: coolify\n"
_CONTEXT = "      context: ../..\n"
_CONTEXT_COOLIFY = "      context: .\n"


def _body(path: Path) -> str:
    """The file without its leading comment header, with LF line endings."""
    lines = path.read_text(encoding="utf-8").splitlines()
    while lines and lines[0].startswith("#"):
        lines.pop(0)
    return "\n".join(lines) + "\n"


def test_plain_docker_compose_needs_no_coolify_network():
    body = _body(_BASE)
    assert "- coolify" not in body
    assert "name: coolify" not in body
    assert "external: true" not in body


def test_plain_docker_compose_builds_from_the_repository_root():
    body = _body(_BASE)
    # backend, frontend and gateway each build from the repository root.
    assert body.count(_CONTEXT) == 3
    assert _CONTEXT_COOLIFY not in body


def test_coolify_compose_is_the_plain_one_plus_the_coolify_differences():
    base = _body(_BASE)
    assert base.count(_BACKEND_NETWORKS) == 1, "backend networks block moved; update this test"
    assert base.count(_NETWORKS) == 1, "top-level networks block moved; update this test"
    expected = (
        base.replace(_BACKEND_NETWORKS, _BACKEND_NETWORKS_COOLIFY)
        .replace(_NETWORKS, _NETWORKS_COOLIFY)
        .replace(_CONTEXT, _CONTEXT_COOLIFY)
    )
    assert _body(_COOLIFY) == expected, (
        "deploy/docker/compose.coolify.yml must equal compose.yml plus the backend's "
        "coolify network and root build contexts; apply the same change to both files"
    )
