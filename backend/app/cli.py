"""Management commands run on the server: ``python -m app.cli <command>``.

Every command reads the same environment variables as the backend
(``POSTGRES_*``, ``SECRET_KEY`` ...), so run it with the backend's
environment loaded (the deploy/bare-metal scripts do that).

``reset-admin-password``
    Restores administrator access without the API. The password is read from
    the terminal without echo (twice), or from one line of standard input with
    ``--password-stdin``; never from the command line, where it would land in
    the shell history and the process list, and it is never printed or logged.
    Exit codes: 0 success, 2 password or email refused, 3 no such account.
``check-config [--database]``
    Validates the effective settings (and, with ``--database``, connects).
    Exit code 1 when any check fails. Prints no secret values.
``list-admins``
    Lists the administrator accounts.
``demo-data-report``
    Shows which demonstration seeders ran and what demo data remains.
``migrate-env --from OLD [--to NEW] [--apply]``
    Merges a working settings file from an earlier installation into the new
    one; a preview unless ``--apply`` is given.
"""

from __future__ import annotations

import argparse
import asyncio
import getpass
import sys
from collections.abc import Sequence
from pathlib import Path

from app.services.admin_access import RecoveryResult, reset_admin_password

EXIT_FAILED = 1
EXIT_REFUSED = 2
EXIT_NOT_FOUND = 3
BACKEND_DIR = Path(__file__).resolve().parent.parent
DEFAULT_ENV_FILE = "/etc/turbo-ea/turbo-ea.env"
LABELS = {"ok": "OK  ", "warn": "WARN", "fail": "FAIL"}


def _read_password(from_stdin: bool) -> str:
    if from_stdin:
        return sys.stdin.readline().rstrip("\r\n")
    first = getpass.getpass("New password: ")
    second = getpass.getpass("Repeat the new password: ")
    if first != second:
        raise ValueError("The two passwords do not match.")
    return first


async def _reset(email: str, password: str, create: bool) -> RecoveryResult:
    from app.database import async_session, engine

    try:
        async with async_session() as db:
            result = await reset_admin_password(db, email=email, password=password, create=create)
            await db.commit()
        return result
    finally:
        await engine.dispose()


def _summary(result: RecoveryResult) -> str:
    if result.created:
        return f"Created administrator {result.email}."
    notes = ["password set", "account active"]
    if result.promoted:
        notes.append("role restored to administrator")
    if result.unlocked:
        notes.append("sign-in lock cleared")
    return f"Updated {result.email}: {', '.join(notes)}."


def _print_checks(checks) -> None:
    for check in checks:
        print(f"  {LABELS[check.level]}  {check.name}: {check.message}")


def _check_config(database: bool) -> int:
    from app.config import settings
    from app.services import install_check

    checks = install_check.check_settings(settings) + install_check.check_runtime()
    if database:
        checks += asyncio.run(install_check.check_database(settings, BACKEND_DIR))
    _print_checks(checks)
    if install_check.failed(checks):
        print("Configuration problems found; the backend should not be started.", file=sys.stderr)
        return EXIT_FAILED
    return 0


async def _with_session(work):
    from app.database import async_session, engine

    try:
        async with async_session() as db:
            return await work(db)
    finally:
        await engine.dispose()


def _admin_line(row) -> str:
    state = [
        "active" if row.is_active else "INACTIVE",
        row.auth_provider,
        "password set" if row.has_password else "no password",
    ]
    if row.locked:
        state.append("LOCKED")
    last = row.last_login.strftime("%Y-%m-%d") if row.last_login else "never"
    return f"{row.email}  ({', '.join(state)}; last sign-in {last})"


def _list_admins() -> int:
    from app.services.install_report import list_admins

    rows = asyncio.run(_with_session(list_admins))
    if not rows:
        print("No administrator account exists.")
    for row in rows:
        print(_admin_line(row))
    return 0


def _demo_data_report() -> int:
    from app.services.install_report import DEMO_EMAIL_DOMAINS, demo_report

    report = asyncio.run(_with_session(demo_report))
    version = f" v{report.profile_version}" if report.profile_version else ""
    print(f"Framework profile: {report.framework_profile or 'not applied yet'}{version}")
    print(f"Cards: {report.total_cards}, users: {report.total_users}")
    print("Demo seeders that have run: " + (", ".join(report.seeders_run) or "none recorded"))
    print(f"Core NORA demo cards present: {report.nora_core_cards} of {report.nora_core_total}")
    print(f"Accounts at {' / '.join(DEMO_EMAIL_DOMAINS)}: {report.demo_accounts}")
    print("This report changes nothing.")
    return 0


def _migrate_env(source: str, target: str, example: str | None, apply: bool) -> int:
    from app.services import env_migration as em

    old_path, new_path = Path(source), Path(target)
    example_path = (
        Path(example) if example else BACKEND_DIR.parent / "deploy/bare-metal/turbo-ea.env.example"
    )
    if not old_path.is_file():
        print(f"Refused: {old_path} does not exist.", file=sys.stderr)
        return EXIT_REFUSED
    if new_path.exists() and old_path.resolve() == new_path.resolve():
        print("Refused: --from and --to are the same file.", file=sys.stderr)
        return EXIT_REFUSED
    example_text = example_path.read_text(encoding="utf-8") if example_path.is_file() else ""
    base_text = new_path.read_text(encoding="utf-8") if new_path.is_file() else example_text
    if not base_text:
        print(f"Refused: neither {new_path} nor {example_path} exists.", file=sys.stderr)
        return EXIT_REFUSED
    old = em.parse_env(old_path.read_text(encoding="utf-8"))
    decisions = em.plan(old, em.parse_env(base_text), em.parse_env(example_text))
    print(f"{'KEY':<34} {'ACTION':<6} NOTE")
    for d in decisions:
        print(f"{d.key:<34} {d.action:<6} {d.note}")
    risky = [d.key for d in decisions if d.action == "take" and em.risky_characters(old[d.key])]
    if risky:
        print(
            "\nCheck these values by hand: they contain quotes or backslashes, which "
            f"systemd interprets: {', '.join(risky)}"
        )
    if not apply:
        print(f"\nPreview only; nothing written. Add --apply to write {new_path}.")
        return 0
    text = em.render(base_text, old, decisions, str(old_path))
    backup = em.write_with_backup(new_path, text, new_path.parent / "backups")
    if backup:
        print(f"\nBacked up the previous file to {backup} (mode 600).")
    print(f"Wrote {new_path}. Run check-config before restarting the backend.")
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="python -m app.cli", description=__doc__.split("\n")[0])
    commands = parser.add_subparsers(dest="command", required=True)
    reset = commands.add_parser(
        "reset-admin-password",
        help="Set a new password on an account and make it a working administrator.",
    )
    reset.add_argument("--email", required=True, help="The account's email address.")
    reset.add_argument(
        "--create",
        action="store_true",
        help="Create the administrator when no account uses the email.",
    )
    reset.add_argument(
        "--password-stdin",
        action="store_true",
        help="Read the password from one line of standard input instead of the terminal.",
    )
    check = commands.add_parser(
        "check-config", help="Validate the settings before starting the backend."
    )
    check.add_argument(
        "--database", action="store_true", help="Also connect to the database and report on it."
    )
    commands.add_parser("list-admins", help="List the administrator accounts.")
    commands.add_parser(
        "demo-data-report", help="Show which demonstration data this installation holds."
    )
    migrate = commands.add_parser(
        "migrate-env", help="Merge an earlier installation's settings file into the new one."
    )
    migrate.add_argument("--from", dest="source", required=True, help="The old settings file.")
    migrate.add_argument("--to", dest="target", default=DEFAULT_ENV_FILE, help="The new file.")
    migrate.add_argument("--example", help="The example file the new one was copied from.")
    migrate.add_argument("--apply", action="store_true", help="Write the merged file.")
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.command == "check-config":
        return _check_config(args.database)
    if args.command == "list-admins":
        return _list_admins()
    if args.command == "demo-data-report":
        return _demo_data_report()
    if args.command == "migrate-env":
        return _migrate_env(args.source, args.target, args.example, args.apply)
    try:
        password = _read_password(args.password_stdin)
        result = asyncio.run(_reset(args.email, password, args.create))
    except LookupError as exc:
        print(f"{exc} Check the address, or pass --create to create it.", file=sys.stderr)
        return EXIT_NOT_FOUND
    except ValueError as exc:
        print(f"Refused: {exc}", file=sys.stderr)
        return EXIT_REFUSED
    print(_summary(result))
    return 0


if __name__ == "__main__":
    sys.exit(main())
