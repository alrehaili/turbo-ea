"""Management commands run on the server: ``python -m app.cli <command>``.

``reset-admin-password`` restores administrator access without the API:

    cd backend
    python -m app.cli reset-admin-password --email admin@example.org

It reads the database settings from the same environment variables as the
backend (``POSTGRES_*``), so run it with the backend's environment loaded.
The password is read from the terminal without echo (twice), or from one line
of standard input with ``--password-stdin``; it is never taken from the
command line, where it would land in the shell history and the process list,
and it is never printed or logged.

Exit codes: 0 success, 2 password or email refused, 3 no such account.
"""

from __future__ import annotations

import argparse
import asyncio
import getpass
import sys
from collections.abc import Sequence

from app.services.admin_access import RecoveryResult, reset_admin_password

EXIT_REFUSED = 2
EXIT_NOT_FOUND = 3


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
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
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
