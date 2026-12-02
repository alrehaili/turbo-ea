"""``python -m app.cli`` — the server-side recovery command's wiring.

The database work is ``reset_admin_password`` (tested in
``tests/services/test_admin_access.py``); these tests cover how the command
reads the password, what it prints, its exit codes, and that the password
never appears in its output."""

from __future__ import annotations

import io
from contextlib import asynccontextmanager
from types import SimpleNamespace

import pytest

from app import cli
from app.services.admin_access import RecoveryResult

PASSWORD = "NewPassword42"


def _result(**kw) -> RecoveryResult:
    base = {"email": "admin@example.org", "created": False, "promoted": False, "unlocked": False}
    return RecoveryResult(**{**base, **kw})


@pytest.fixture
def calls(monkeypatch):
    """Replace the database step; record what it was asked to do."""
    seen: list[tuple[str, str, bool]] = []
    outcome: dict = {"value": _result()}

    async def fake_reset(email, password, create):
        seen.append((email, password, create))
        value = outcome["value"]
        if isinstance(value, Exception):
            raise value
        return value

    monkeypatch.setattr(cli, "_reset", fake_reset)
    return SimpleNamespace(seen=seen, outcome=outcome)


def _stdin(monkeypatch, text: str) -> None:
    monkeypatch.setattr(cli.sys, "stdin", io.StringIO(text))


class TestReadingThePassword:
    def test_stdin_reads_one_line_without_its_newline(self, monkeypatch, calls):
        _stdin(monkeypatch, PASSWORD + "\r\nignored second line\n")
        assert cli.main(["reset-admin-password", "--email", "a@b.org", "--password-stdin"]) == 0
        assert calls.seen == [("a@b.org", PASSWORD, False)]

    def test_the_terminal_prompt_asks_twice(self, monkeypatch, calls):
        prompts = []

        def fake_getpass(prompt):
            prompts.append(prompt)
            return PASSWORD

        monkeypatch.setattr(cli.getpass, "getpass", fake_getpass)
        assert cli.main(["reset-admin-password", "--email", "a@b.org"]) == 0
        assert prompts == ["New password: ", "Repeat the new password: "]
        assert calls.seen == [("a@b.org", PASSWORD, False)]

    def test_two_different_entries_are_refused_before_the_database(
        self, monkeypatch, calls, capsys
    ):
        answers = iter([PASSWORD, PASSWORD + "x"])
        monkeypatch.setattr(cli.getpass, "getpass", lambda _p: next(answers))
        assert cli.main(["reset-admin-password", "--email", "a@b.org"]) == cli.EXIT_REFUSED
        assert calls.seen == []
        assert "do not match" in capsys.readouterr().err

    def test_create_is_passed_through(self, monkeypatch, calls):
        _stdin(monkeypatch, PASSWORD + "\n")
        argv = ["reset-admin-password", "--email", "a@b.org", "--create", "--password-stdin"]
        assert cli.main(argv) == 0
        assert calls.seen[0][2] is True


class TestOutcomes:
    def test_refused_password_exits_2_and_never_echoes_it(self, monkeypatch, calls, capsys):
        _stdin(monkeypatch, PASSWORD + "\n")
        calls.outcome["value"] = ValueError("Password must contain at least one digit")
        argv = ["reset-admin-password", "--email", "a@b.org", "--password-stdin"]
        assert cli.main(argv) == cli.EXIT_REFUSED
        out = capsys.readouterr()
        assert "Refused: Password must contain at least one digit" in out.err
        assert PASSWORD not in out.out + out.err

    def test_unknown_account_exits_3_and_suggests_create(self, monkeypatch, calls, capsys):
        _stdin(monkeypatch, PASSWORD + "\n")
        calls.outcome["value"] = LookupError("No account uses the email a@b.org.")
        argv = ["reset-admin-password", "--email", "a@b.org", "--password-stdin"]
        assert cli.main(argv) == cli.EXIT_NOT_FOUND
        err = capsys.readouterr().err
        assert "No account uses the email a@b.org." in err and "--create" in err

    def test_success_prints_the_summary_and_never_the_password(self, monkeypatch, calls, capsys):
        _stdin(monkeypatch, PASSWORD + "\n")
        calls.outcome["value"] = _result(promoted=True, unlocked=True)
        argv = ["reset-admin-password", "--email", "a@b.org", "--password-stdin"]
        assert cli.main(argv) == 0
        out = capsys.readouterr()
        assert out.out.strip() == (
            "Updated admin@example.org: password set, account active, "
            "role restored to administrator, sign-in lock cleared."
        )
        assert PASSWORD not in out.out + out.err

    def test_email_is_required(self, capsys):
        with pytest.raises(SystemExit) as exited:
            cli.main(["reset-admin-password"])
        assert exited.value.code == 2

    def test_a_command_is_required(self):
        with pytest.raises(SystemExit):
            cli.main([])


class TestSummary:
    @pytest.mark.parametrize(
        ("kw", "expected"),
        [
            ({"created": True}, "Created administrator admin@example.org."),
            ({}, "Updated admin@example.org: password set, account active."),
            (
                {"promoted": True},
                "Updated admin@example.org: password set, account active, "
                "role restored to administrator.",
            ),
            (
                {"unlocked": True},
                "Updated admin@example.org: password set, account active, sign-in lock cleared.",
            ),
        ],
    )
    def test_names_what_changed(self, kw, expected):
        assert cli._summary(_result(**kw)) == expected


class TestDatabaseStep:
    async def test_commits_and_releases_the_connections(self, monkeypatch):
        events: list[str] = []

        class Session:
            async def commit(self):
                events.append("commit")

        @asynccontextmanager
        async def factory():
            yield Session()

        class Engine:
            async def dispose(self):
                events.append("dispose")

        async def fake_reset(db, *, email, password, create):
            events.append(f"reset:{email}:{create}")
            return _result()

        monkeypatch.setattr("app.database.async_session", factory)
        monkeypatch.setattr("app.database.engine", Engine())
        monkeypatch.setattr(cli, "reset_admin_password", fake_reset)

        assert await cli._reset("a@b.org", PASSWORD, True) == _result()
        assert events == ["reset:a@b.org:True", "commit", "dispose"]

    async def test_releases_the_connections_when_the_reset_fails(self, monkeypatch):
        events: list[str] = []

        @asynccontextmanager
        async def factory():
            yield SimpleNamespace()

        class Engine:
            async def dispose(self):
                events.append("dispose")

        async def failing_reset(db, **_kw):
            raise LookupError("nobody")

        monkeypatch.setattr("app.database.async_session", factory)
        monkeypatch.setattr("app.database.engine", Engine())
        monkeypatch.setattr(cli, "reset_admin_password", failing_reset)

        with pytest.raises(LookupError):
            await cli._reset("a@b.org", PASSWORD, False)
        assert events == ["dispose"]
