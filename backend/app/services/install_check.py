"""Checks an installation's configuration before the backend starts.

``python -m app.cli check-config`` runs these against the effective settings
(``app.config.settings``, read from the environment exactly as the backend
reads it), so a bad value is reported once, by name, instead of surfacing as
a crash inside a systemd restart loop. ``--database`` adds a real connection
with the backend's own driver and TLS settings.

Nothing here prints a secret: a value is described ("set, 86 characters",
"a placeholder"), never shown.
"""

from __future__ import annotations

import os
import re
import socket
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from app.config import _DEFAULT_SECRET_KEYS

OK, WARN, FAIL = "ok", "warn", "fail"

# Passwords the shipped examples and guides use as stand-ins. A backend
# started with one of them fails with "password authentication failed", which
# reads like a database problem rather than an unedited settings file.
PLACEHOLDER_DB_PASSWORDS = frozenset(
    {"", "change-me", "changeme", "replace-with-a-strong-password", "password", "postgres"}
)
# The code default when POSTGRES_PASSWORD is not set at all.
DEFAULT_DB_PASSWORD = "turboea"
SSL_MODES = frozenset({"disable", "allow", "prefer", "require", "verify-ca", "verify-full"})
PROFILES = frozenset({"nora", "togaf", "govorg"})
DEMO_FLAGS = ("SEED_DEMO", "SEED_BPM", "SEED_PPM", "SEED_SECURITY", "SEED_NORA")
MIN_SECRET_KEY_LENGTH = 32
_ORIGIN_RE = re.compile(r"^https?://(\[[0-9A-Fa-f:.]+\]|[A-Za-z0-9.-]+)(:\d{1,5})?$")


@dataclass(frozen=True)
class Check:
    level: str
    name: str
    message: str


def failed(checks: list[Check]) -> bool:
    return any(c.level == FAIL for c in checks)


def _secret_key(value: str) -> Check:
    if not value:
        return Check(FAIL, "SECRET_KEY", "empty")
    if value in _DEFAULT_SECRET_KEYS or value.lower().startswith(("changeme", "change-me")):
        return Check(
            FAIL,
            "SECRET_KEY",
            "still a placeholder from an example file; the backend refuses to start with it",
        )
    if len(value) < MIN_SECRET_KEY_LENGTH:
        return Check(WARN, "SECRET_KEY", f"set, but only {len(value)} characters")
    return Check(OK, "SECRET_KEY", f"set, {len(value)} characters")


def _db_password(value: str) -> Check:
    if value.strip().lower() in PLACEHOLDER_DB_PASSWORDS:
        return Check(FAIL, "POSTGRES_PASSWORD", "empty or a placeholder from an example file")
    if value == DEFAULT_DB_PASSWORD:
        return Check(
            WARN,
            "POSTGRES_PASSWORD",
            "the code default; set POSTGRES_PASSWORD to the database role's real password",
        )
    return Check(OK, "POSTGRES_PASSWORD", "set")


def _origins(origins: list[str]) -> list[Check]:
    values = [o for o in origins if o]
    if not values:
        return [Check(FAIL, "ALLOWED_ORIGINS", "empty")]
    checks = []
    for origin in values:
        if origin == "*":
            checks.append(Check(FAIL, "ALLOWED_ORIGINS", "'*' is not allowed with sign-in cookies"))
        elif not _ORIGIN_RE.match(origin):
            checks.append(
                Check(
                    FAIL,
                    "ALLOWED_ORIGINS",
                    f"'{origin}' is not scheme://host[:port] (no path, no trailing slash)",
                )
            )
    if not checks:
        checks.append(Check(OK, "ALLOWED_ORIGINS", ", ".join(values)))
    return checks


def _bootstrap(email: str, password: str) -> list[Check]:
    from app.services.admin_access import _credentials

    if not email and not password:
        return []
    if not email or not password:
        missing = "EMAIL" if not email else "PASSWORD"
        return [
            Check(
                FAIL,
                "TURBO_EA_BOOTSTRAP_ADMIN",
                f"TURBO_EA_BOOTSTRAP_ADMIN_{missing} is empty; set both or neither",
            )
        ]
    try:
        _credentials(email, password)
    except ValueError as exc:
        return [Check(FAIL, "TURBO_EA_BOOTSTRAP_ADMIN", str(exc))]
    return [
        Check(
            WARN,
            "TURBO_EA_BOOTSTRAP_ADMIN",
            "a password is configured: it is used only while the database has no "
            "administrator; empty it after the first sign-in",
        )
    ]


def check_settings(settings: Any) -> list[Check]:
    """Validate the effective settings; never reads the database."""
    checks: list[Check] = []
    env = settings.ENVIRONMENT
    if env == "production":
        checks.append(Check(OK, "ENVIRONMENT", "production"))
    else:
        checks.append(
            Check(
                WARN,
                "ENVIRONMENT",
                f"'{env}': production installs use ENVIRONMENT=production, which keeps "
                "the start-up security checks on",
            )
        )
    checks.append(_secret_key(settings.SECRET_KEY))
    checks.append(_db_password(settings.POSTGRES_PASSWORD))
    if settings.POSTGRES_SSLMODE not in SSL_MODES:
        checks.append(
            Check(FAIL, "POSTGRES_SSLMODE", f"'{settings.POSTGRES_SSLMODE}' is not a libpq mode")
        )
    root_cert = settings.POSTGRES_SSLROOTCERT
    if root_cert and not os.access(root_cert, os.R_OK):
        checks.append(Check(FAIL, "POSTGRES_SSLROOTCERT", f"{root_cert} is not readable"))
    if not str(settings.POSTGRES_PORT).isdigit():
        checks.append(Check(FAIL, "POSTGRES_PORT", f"'{settings.POSTGRES_PORT}' is not a number"))
    checks.extend(_origins(settings.ALLOWED_ORIGINS))
    checks.extend(_bootstrap(settings.BOOTSTRAP_ADMIN_EMAIL, settings.BOOTSTRAP_ADMIN_PASSWORD))

    if settings.RESET_DB:
        checks.append(
            Check(FAIL, "RESET_DB", "true: the next start DROPS EVERY TABLE; set RESET_DB=false")
        )
    if settings.RESET_NORA_DEMO:
        effect = (
            "deletes and re-seeds the NORA demo cards on every start"
            if settings.SEED_NORA
            else "has no effect without SEED_NORA=true"
        )
        checks.append(Check(WARN, "RESET_NORA_DEMO", f"true: {effect}; set it to false"))
    demo = [flag for flag in DEMO_FLAGS if getattr(settings, flag)]
    if demo:
        checks.append(
            Check(
                WARN,
                "SEED_*",
                f"{', '.join(demo)} add demonstration data (sample cards, documents and "
                "demo accounts); leave them false for an organisation's real data",
            )
        )
    profile = (settings.SEED_PROFILE or "").strip().lower()
    if profile not in PROFILES:
        checks.append(Check(FAIL, "SEED_PROFILE", f"'{profile}' is not nora, togaf or govorg"))
    else:
        checks.append(Check(OK, "SEED_PROFILE", profile))
    if settings.AI_AUTO_CONFIGURE:
        checks.append(
            Check(WARN, "AI_AUTO_CONFIGURE", "true: the backend looks for a model endpoint")
        )
    return checks


def check_runtime(home: Path | None = None, data_dir: Path | None = None) -> list[Check]:
    """The process's HOME and the data folder, as the service account sees them.

    The PostgreSQL driver looks for client certificates in ~/.postgresql when
    TLS is negotiated. A HOME the account cannot enter (an old /home/turboea,
    or any /home path under systemd's ProtectHome=) makes every connection
    fail with PermissionError, which is a filesystem problem, not TLS.
    """
    checks: list[Check] = []
    home = home if home is not None else Path(os.environ.get("HOME") or Path.home())
    try:
        exists = home.is_dir()
        (home / ".postgresql").exists()
    except PermissionError:
        checks.append(
            Check(
                FAIL,
                "HOME",
                f"{home} is not accessible to this account; the service sets "
                "HOME=/opt/turbo-ea (Environment= in turbo-ea-backend.service)",
            )
        )
    else:
        if exists and os.access(home, os.R_OK | os.X_OK):
            checks.append(Check(OK, "HOME", str(home)))
        else:
            checks.append(Check(FAIL, "HOME", f"{home} does not exist or cannot be entered"))
    data_dir = data_dir if data_dir is not None else Path("data")
    if data_dir.is_dir() and os.access(data_dir, os.W_OK | os.X_OK):
        checks.append(Check(OK, "data", f"{data_dir.resolve()} is writable"))
    else:
        checks.append(
            Check(FAIL, "data", f"{data_dir.resolve()} is missing or not writable by this account")
        )
    return checks


def _root_cause(exc: BaseException) -> BaseException:
    """The driver's exception under SQLAlchemy's wrappers."""
    seen = set()
    while id(exc) not in seen:
        seen.add(id(exc))
        inner = getattr(exc, "orig", None) or exc.__cause__
        if inner is None:
            break
        exc = inner
    return exc


def classify_connection_error(exc: BaseException, settings: Any) -> Check:
    """Name the kind of failure, so a wrong password is never mistaken for a
    network problem (or the other way round)."""
    cause = _root_cause(exc)
    kind = type(cause).__name__
    target = f"{settings.POSTGRES_HOST}:{settings.POSTGRES_PORT}"
    if kind in ("InvalidPasswordError", "InvalidAuthorizationSpecificationError"):
        return Check(
            FAIL,
            "database",
            f"authentication failed for role '{settings.POSTGRES_USER}' at {target}: "
            "POSTGRES_PASSWORD does not match the role's password (or pg_hba.conf "
            "refuses it). Restore the working value from the previous settings file "
            "rather than resetting the role's password.",
        )
    if kind == "InvalidCatalogNameError":
        return Check(
            FAIL,
            "database",
            f"database '{settings.POSTGRES_DB}' does not exist at {target}; check "
            "POSTGRES_DB and POSTGRES_PORT (another cluster?)",
        )
    if isinstance(cause, PermissionError):
        return Check(
            FAIL,
            "database",
            f"a file could not be read while connecting ({cause.filename or cause}): "
            "a filesystem permission problem, usually an inaccessible HOME; "
            "not a password or TLS problem",
        )
    if isinstance(cause, (ConnectionError, socket.gaierror, TimeoutError, OSError)):
        return Check(
            FAIL,
            "database",
            f"cannot reach PostgreSQL at {target} ({kind}): is it running, and are "
            "POSTGRES_HOST and POSTGRES_PORT right?",
        )
    return Check(FAIL, "database", f"connection failed: {kind}: {cause}")


def _scripts(backend_dir: Path):
    from alembic.config import Config
    from alembic.script import ScriptDirectory

    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    return ScriptDirectory.from_config(cfg)


def schema_check(revision: str | None, backend_dir: Path) -> Check:
    """Compare the database's schema revision with the code's."""
    scripts = _scripts(backend_dir)
    head = scripts.get_current_head()
    if revision is None:
        return Check(OK, "schema", "empty database: the first start creates the schema")
    if revision == head:
        return Check(OK, "schema", f"at revision {revision}, matching this code")
    try:
        known = scripts.get_revision(revision) is not None
    except Exception:  # noqa: BLE001 - alembic raises several kinds for an unknown id
        known = False
    if not known:
        return Check(
            FAIL,
            "schema",
            f"at revision {revision}, which this code does not know: newer code already "
            "upgraded this database. Run that code again, or restore the backup taken "
            "before the upgrade; older code cannot run on it.",
        )
    return Check(
        WARN,
        "schema",
        f"at revision {revision}; this code expects {head}. The next start "
        "upgrades the database: back it up first.",
    )


async def check_database(settings: Any, backend_dir: Path) -> list[Check]:
    """Connect once with the backend's driver and TLS settings and report the
    role, the owner of the database and its schema revision."""
    from sqlalchemy import column, func, select, table
    from sqlalchemy.ext.asyncio import create_async_engine
    from sqlalchemy.pool import NullPool

    from app.core.database_tls import database_connect_args

    connect_args = database_connect_args(settings.POSTGRES_SSLMODE, settings.POSTGRES_SSLROOTCERT)
    connect_args["timeout"] = 10
    engine = create_async_engine(
        settings.database_url, poolclass=NullPool, connect_args=connect_args
    )
    pg_database = table("pg_database", column("datname"), column("datdba"))
    alembic_version = table("alembic_version", column("version_num"))
    checks: list[Check] = []
    try:
        async with engine.connect() as conn:
            role, database = (
                await conn.execute(select(func.current_user(), func.current_database()))
            ).one()
            owner = await conn.scalar(
                select(func.pg_get_userbyid(pg_database.c.datdba)).where(
                    pg_database.c.datname == database
                )
            )
            has_schema = await conn.scalar(select(func.to_regclass("alembic_version")))
            revision = (
                await conn.scalar(select(alembic_version.c.version_num).limit(1))
                if has_schema
                else None
            )
    except Exception as exc:  # noqa: BLE001 - every failure is reported, by kind
        return [classify_connection_error(exc, settings)]
    finally:
        await engine.dispose()

    checks.append(Check(OK, "database", f"signed in to '{database}' as '{role}'"))
    if owner != role:
        checks.append(
            Check(
                WARN,
                "database owner",
                f"'{database}' belongs to '{owner}', not '{role}': schema upgrades may "
                f"fail; ALTER DATABASE {database} OWNER TO {role}",
            )
        )
    checks.append(schema_check(revision, backend_dir))
    return checks


def schema_needs_upgrade(checks: list[Check]) -> bool:
    return any(c.name == "schema" and c.level == WARN for c in checks)
