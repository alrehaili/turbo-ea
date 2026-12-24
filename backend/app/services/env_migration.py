"""Carry a working settings file from an earlier installation into a new one.

An earlier install keeps its settings elsewhere (``/opt/turbo-ea/.env``, a
Docker Compose ``.env``) while the bare-metal service reads
``/etc/turbo-ea/turbo-ea.env``. Copying the example over the new path gives a
file full of placeholders that the backend only trips over at its next
restart. ``python -m app.cli migrate-env`` merges instead:

* a value the new file does not have yet, or still has as a placeholder or
  as the example's own value, is taken from the old file;
* a value the new file already set to something real is kept, and reported
  when the old file disagrees;
* destructive one-shot flags (``RESET_DB``, ``RESET_NORA_DEMO``) and the
  demo-data switches are never carried; settings that only mean something to
  Docker Compose are left behind.

The report names keys and what happens to them, never their values.
"""

from __future__ import annotations

import os
import re
import shutil
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

from app.services.install_check import DEFAULT_DB_PASSWORD, PLACEHOLDER_DB_PASSWORDS

_KEY_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")

NEVER_CARRIED = {
    "RESET_DB": "drops every table on start",
    "RESET_NORA_DEMO": "no longer exists",
}
DEMO_SWITCHES = ("SEED_DEMO", "SEED_BPM", "SEED_PPM", "SEED_SECURITY", "SEED_NORA")
# No such metamodel any more; the new file's own value decides.
RETIRED_VALUES = {"SEED_PROFILE": "nora"}
# Read by Docker Compose or the container images, not by the backend process.
DOCKER_ONLY_PREFIXES = ("COMPOSE_", "NGINX_", "OLLAMA_", "DOCKER_")
DOCKER_ONLY_KEYS = frozenset(
    {"TURBO_EA_TAG", "HOST_PORT", "TURBO_EA_EMBED_ALLOWED_ORIGINS", "BACKEND_PORT"}
)
# Compose service names: meaningless outside the compose network.
COMPOSE_HOSTS = frozenset({"db", "postgres", "backend", "ollama"})


def is_secret(key: str) -> bool:
    return key == "SECRET_KEY" or key.endswith(("_PASSWORD", "_SECRET", "_TOKEN", "_KEY"))


def parse_env(text: str) -> dict[str, str]:
    """``KEY=value`` lines, last one wins. Accepts ``export KEY=...`` and one
    pair of surrounding quotes (Compose files use both); skips comments."""
    values: dict[str, str] = {}
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        if line.startswith("export "):
            line = line[len("export ") :].lstrip()
        key, _, value = line.partition("=")
        key = key.strip()
        if not _KEY_RE.match(key):
            continue
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
            value = value[1:-1]
        values[key] = value
    return values


def _is_placeholder(key: str, value: str, example: dict[str, str] | None = None) -> bool:
    """Empty, a known stand-in, or (when ``example`` is given) the example
    file's own value, i.e. never edited."""
    if value == "":
        return True
    if key == "SECRET_KEY":
        from app.config import _DEFAULT_SECRET_KEYS

        return value in _DEFAULT_SECRET_KEYS or value.lower().startswith(("changeme", "change-me"))
    if key == "POSTGRES_PASSWORD":
        return value.strip().lower() in PLACEHOLDER_DB_PASSWORDS or value == DEFAULT_DB_PASSWORD
    return example is not None and key in example and example[key] == value


@dataclass(frozen=True)
class Decision:
    key: str
    action: str  # "take" | "keep" | "skip"
    note: str


def plan(old: dict[str, str], new: dict[str, str], example: dict[str, str]) -> list[Decision]:
    """Decide, key by key, what the merged file holds."""
    decisions: list[Decision] = []
    for key in sorted(set(old) | set(new)):
        in_old, in_new = key in old, key in new
        old_value, new_value = old.get(key, ""), new.get(key, "")
        if key in NEVER_CARRIED:
            note = f"never carried over ({NEVER_CARRIED[key]})"
            if in_old and old_value.lower() in ("1", "true", "yes"):
                note += "; it was true in the old file"
            decisions.append(Decision(key, "keep" if in_new else "skip", note))
        elif key in DEMO_SWITCHES:
            note = "demo-data switch: kept as in the new file"
            if in_old and old_value.lower() in ("1", "true", "yes"):
                note += "; it was true in the old file, turn it on deliberately if wanted"
            decisions.append(Decision(key, "keep" if in_new else "skip", note))
        elif in_old and RETIRED_VALUES.get(key) == old_value.lower():
            note = f"{old_value} no longer exists: the new file's value is used"
            decisions.append(Decision(key, "keep" if in_new else "skip", note))
        elif key in DOCKER_ONLY_KEYS or key.startswith(DOCKER_ONLY_PREFIXES):
            action = "keep" if in_new else "skip"
            decisions.append(Decision(key, action, "Docker Compose setting, not read here"))
        elif not in_old:
            note = "only in the new file"
            if key in ("SECRET_KEY", "POSTGRES_PASSWORD") and _is_placeholder(key, new_value):
                note += "; STILL A PLACEHOLDER: set it before starting the backend"
            decisions.append(Decision(key, "keep", note))
        elif key == "POSTGRES_HOST" and old_value in COMPOSE_HOSTS:
            decisions.append(
                Decision(key, "keep", "old value is a Compose service name, not carried")
            )
        elif _is_placeholder(key, old_value):
            decisions.append(Decision(key, "keep", "old value is empty or a placeholder"))
        elif in_new and new_value == old_value:
            decisions.append(Decision(key, "keep", "same in both files"))
        elif not in_new or _is_placeholder(key, new_value, example):
            what = "missing" if not in_new else "a placeholder or the example's value"
            decisions.append(Decision(key, "take", f"from the old file (new file: {what})"))
        else:
            decisions.append(
                Decision(key, "keep", "DIFFERS: the new file's value is kept; check which is right")
            )
    return decisions


def risky_characters(value: str) -> bool:
    """systemd's EnvironmentFile= interprets quotes and backslashes."""
    return any(ch in value for ch in "\"'\\")


def render(base_text: str, old: dict[str, str], decisions: list[Decision], source: str) -> str:
    """The new file: ``base_text`` with taken values substituted in place and
    keys it lacks appended in one marked section."""
    taken = {d.key: old[d.key] for d in decisions if d.action == "take"}
    lines = base_text.splitlines()
    present: set[str] = set()
    for i, raw in enumerate(lines):
        stripped = raw.strip()
        if stripped.startswith("#") or "=" not in stripped:
            continue
        key = stripped.partition("=")[0].strip()
        if key in taken:
            lines[i] = f"{key}={taken[key]}"
            present.add(key)
    missing = [k for k in taken if k not in present]
    if missing:
        lines += ["", f"# --- Carried over from {source} ---"]
        lines += [f"{key}={taken[key]}" for key in missing]
    return "\n".join(lines) + "\n"


def write_with_backup(target: Path, text: str, backup_dir: Path) -> Path | None:
    """Replace ``target`` atomically, keeping its owner and mode; back the old
    file up first (mode 600). Returns the backup's path, if one was made."""
    backup = None
    stat = target.stat() if target.exists() else None
    if stat is not None:
        backup_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
        stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
        backup = backup_dir / f"{target.name}.{stamp}"
        shutil.copyfile(target, backup)
        os.chmod(backup, 0o600)
    tmp = target.with_name(f".{target.name}.new")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(text)
    if stat is not None:
        os.chmod(tmp, stat.st_mode & 0o777)
        if hasattr(os, "chown"):
            os.chown(tmp, stat.st_uid, stat.st_gid)
    os.replace(tmp, target)
    return backup
