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


class TestCheckConfig:
    @pytest.fixture
    def checks(self, monkeypatch):
        from app.services import install_check as ic

        state = {
            "settings": [ic.Check(ic.OK, "SECRET_KEY", "set, 80 characters")],
            "runtime": [ic.Check(ic.OK, "HOME", "/opt/turbo-ea")],
            "database": [ic.Check(ic.OK, "database", "signed in")],
            "database_called": False,
        }
        monkeypatch.setattr(ic, "check_settings", lambda s: list(state["settings"]))
        monkeypatch.setattr(ic, "check_runtime", lambda: list(state["runtime"]))

        async def fake_database(settings, backend_dir):
            state["database_called"] = True
            assert backend_dir == cli.BACKEND_DIR
            return list(state["database"])

        monkeypatch.setattr(ic, "check_database", fake_database)
        return state

    def test_all_ok_exits_0_and_prints_each_line(self, checks, capsys):
        assert cli.main(["check-config"]) == 0
        out = capsys.readouterr().out
        assert "  OK    SECRET_KEY: set, 80 characters\n" in out
        assert "  OK    HOME: /opt/turbo-ea\n" in out
        assert checks["database_called"] is False

    def test_database_only_when_asked(self, checks, capsys):
        assert cli.main(["check-config", "--database"]) == 0
        assert checks["database_called"] is True
        assert "  OK    database: signed in" in capsys.readouterr().out

    def test_a_failure_exits_1(self, checks, capsys):
        from app.services import install_check as ic

        checks["database"] = [ic.Check(ic.FAIL, "database", "authentication failed")]
        assert cli.main(["check-config", "--database"]) == cli.EXIT_FAILED
        captured = capsys.readouterr()
        assert "  FAIL  database: authentication failed" in captured.out
        assert "should not be started" in captured.err

    def test_a_warning_still_exits_0(self, checks, capsys):
        from app.services import install_check as ic

        checks["runtime"] = [ic.Check(ic.WARN, "schema", "upgrade pending")]
        assert cli.main(["check-config"]) == 0
        assert "  WARN  schema: upgrade pending" in capsys.readouterr().out


def _report_session(monkeypatch, value):
    async def fake(work):
        return value

    monkeypatch.setattr(cli, "_with_session", fake)


class TestListAdmins:
    def test_prints_each_admin_with_its_state(self, monkeypatch, capsys):
        from datetime import datetime

        from app.services.install_report import AdminRow

        rows = [
            AdminRow("a@example.org", True, "local", True, False, datetime(2026, 11, 30, 9)),
            AdminRow("b@example.org", False, "sso", False, True, None),
        ]
        _report_session(monkeypatch, rows)
        assert cli.main(["list-admins"]) == 0
        assert capsys.readouterr().out.splitlines() == [
            "a@example.org  (active, local, password set; last sign-in 2026-11-30)",
            "b@example.org  (INACTIVE, sso, no password, LOCKED; last sign-in never)",
        ]

    def test_says_when_there_is_none(self, monkeypatch, capsys):
        _report_session(monkeypatch, [])
        assert cli.main(["list-admins"]) == 0
        assert capsys.readouterr().out == "No administrator account exists.\n"


class TestDemoDataReport:
    def test_prints_the_report_and_changes_nothing(self, monkeypatch, capsys):
        from app.services.install_report import DemoReport

        report = DemoReport("nora", 19, ["benefits", "nora_governance"], 3, 40, 2, 120, 9)
        _report_session(monkeypatch, report)
        assert cli.main(["demo-data-report"]) == 0
        assert capsys.readouterr().out.splitlines() == [
            "Framework profile: nora v19",
            "Cards: 120, users: 9",
            "Demo seeders that have run: benefits, nora_governance",
            "Core NORA demo cards present: 3 of 40",
            "Accounts at @turboea.demo / @nexatech.demo: 2",
            "This report changes nothing.",
        ]

    def test_a_fresh_install(self, monkeypatch, capsys):
        from app.services.install_report import DemoReport

        _report_session(monkeypatch, DemoReport(None, None, [], 0, 40, 0, 0, 1))
        cli.main(["demo-data-report"])
        out = capsys.readouterr().out
        assert "Framework profile: not applied yet\n" in out
        assert "Demo seeders that have run: none recorded\n" in out


class TestWithSession:
    async def test_releases_the_connections_after_the_work(self, monkeypatch):
        import app.database as database

        events = []

        @asynccontextmanager
        async def factory():
            yield "session"

        class Engine:
            async def dispose(self):
                events.append("dispose")

        monkeypatch.setattr(database, "async_session", factory)
        monkeypatch.setattr(database, "engine", Engine())

        async def work(db):
            events.append(db)
            return 7

        assert await cli._with_session(work) == 7
        assert events == ["session", "dispose"]


class TestMigrateEnv:
    EXAMPLE = "SECRET_KEY=changeme_x\nPOSTGRES_PASSWORD=change-me\nRESET_DB=false\n"

    def _files(self, tmp_path, old: str, new: str | None = None):
        (tmp_path / "example").write_text(self.EXAMPLE)
        (tmp_path / "old.env").write_text(old)
        if new is not None:
            (tmp_path / "new.env").write_text(new)
        return [
            "migrate-env",
            "--from",
            str(tmp_path / "old.env"),
            "--to",
            str(tmp_path / "new.env"),
            "--example",
            str(tmp_path / "example"),
        ]

    def test_preview_writes_nothing_and_shows_no_values(self, tmp_path, capsys):
        args = self._files(tmp_path, "SECRET_KEY=" + "k" * 70 + "\nPOSTGRES_PASSWORD=pw-secret\n")
        assert cli.main(args) == 0
        out = capsys.readouterr().out
        assert not (tmp_path / "new.env").exists()
        assert "Preview only" in out
        assert "pw-secret" not in out and "k" * 70 not in out
        assert "SECRET_KEY" in out and "take" in out

    def test_apply_starts_from_the_example_and_carries_the_real_values(self, tmp_path, capsys):
        args = self._files(tmp_path, "SECRET_KEY=" + "k" * 70 + "\nRESET_DB=true\n")
        assert cli.main([*args, "--apply"]) == 0
        written = (tmp_path / "new.env").read_text()
        assert "SECRET_KEY=" + "k" * 70 in written
        assert "RESET_DB=false" in written
        assert "Backed up" not in capsys.readouterr().out

    def test_apply_backs_up_an_existing_file(self, tmp_path, capsys):
        args = self._files(tmp_path, "POSTGRES_PASSWORD=real\n", new=self.EXAMPLE)
        assert cli.main([*args, "--apply"]) == 0
        assert "Backed up the previous file" in capsys.readouterr().out
        (backup,) = (tmp_path / "backups").iterdir()
        assert backup.read_text() == self.EXAMPLE
        assert "POSTGRES_PASSWORD=real" in (tmp_path / "new.env").read_text()

    def test_flags_values_systemd_would_reinterpret(self, tmp_path, capsys):
        args = self._files(tmp_path, 'POSTGRES_PASSWORD=pa"ss\n')
        cli.main(args)
        assert "Check these values by hand" in capsys.readouterr().out

    def test_missing_old_file_is_refused(self, tmp_path, capsys):
        args = ["migrate-env", "--from", str(tmp_path / "nope"), "--to", str(tmp_path / "n")]
        assert cli.main(args) == cli.EXIT_REFUSED
        assert "does not exist" in capsys.readouterr().err

    def test_same_file_is_refused(self, tmp_path, capsys):
        f = tmp_path / "same.env"
        f.write_text("A=1\n")
        assert cli.main(["migrate-env", "--from", str(f), "--to", str(f)]) == cli.EXIT_REFUSED
        assert "same file" in capsys.readouterr().err

    def test_nothing_to_start_from_is_refused(self, tmp_path, capsys):
        (tmp_path / "old.env").write_text("A=1\n")
        args = [
            "migrate-env",
            "--from",
            str(tmp_path / "old.env"),
            "--to",
            str(tmp_path / "new.env"),
            "--example",
            str(tmp_path / "missing-example"),
        ]
        assert cli.main(args) == cli.EXIT_REFUSED
        assert "neither" in capsys.readouterr().err

    def test_the_default_example_is_the_bare_metal_one(self):
        assert (cli.BACKEND_DIR.parent / "deploy/bare-metal/turbo-ea.env.example").is_file()
