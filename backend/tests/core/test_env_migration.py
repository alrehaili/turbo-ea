"""Carrying an earlier installation's settings into the new settings file
(``python -m app.cli migrate-env``, ``app/services/env_migration.py``)."""

from __future__ import annotations

import os
import stat

import pytest

from app.services import env_migration as em

EXAMPLE = {
    "SECRET_KEY": "changeme_generate_with_python_c_import_secrets_print_secrets_token_urlsafe_64",
    "POSTGRES_PASSWORD": "change-me",
    "POSTGRES_HOST": "localhost",
    "ALLOWED_ORIGINS": "https://ea.example.org",
    "RESET_DB": "false",
    "SEED_NORA": "false",
}


def _decision(decisions, key):
    return next(d for d in decisions if d.key == key)


class TestParse:
    def test_reads_systemd_and_compose_forms(self):
        text = "\n".join(
            [
                "# comment",
                "",
                "A=1",
                "export B=two",
                'C="quoted value"',
                "D='single'",
                "E=keeps=equals",
                "not a line",
                "9BAD=x",
                "A=last wins",
                "  F = spaced  ",
            ]
        )
        assert em.parse_env(text) == {
            "A": "last wins",
            "B": "two",
            "C": "quoted value",
            "D": "single",
            "E": "keeps=equals",
            "F": "spaced",
        }

    def test_unbalanced_quotes_stay(self):
        assert em.parse_env('A="half') == {"A": '"half'}
        assert em.parse_env('A="') == {"A": '"'}


class TestPlan:
    def test_the_reported_case_restores_the_working_values(self):
        # New file copied from the example; old file had the real values.
        old = {
            "SECRET_KEY": "x" * 80,
            "POSTGRES_PASSWORD": "the-working-one",
            "POSTGRES_HOST": "localhost",
            "ALLOWED_ORIGINS": "http://192.0.2.10:8090",
        }
        decisions = em.plan(old, dict(EXAMPLE), EXAMPLE)
        for key in ("SECRET_KEY", "POSTGRES_PASSWORD", "ALLOWED_ORIGINS"):
            assert _decision(decisions, key).action == "take", key
        assert _decision(decisions, "POSTGRES_HOST").note == "same in both files"

    def test_a_real_value_in_the_new_file_is_kept_and_the_conflict_named(self):
        decisions = em.plan(
            {"POSTGRES_PASSWORD": "old-real"}, {"POSTGRES_PASSWORD": "new-real"}, EXAMPLE
        )
        d = _decision(decisions, "POSTGRES_PASSWORD")
        assert d.action == "keep"
        assert d.note.startswith("DIFFERS")

    def test_missing_from_the_new_file_is_taken(self):
        d = _decision(em.plan({"SMTP_HOST": "mail.example.org"}, {}, EXAMPLE), "SMTP_HOST")
        assert (d.action, d.note) == ("take", "from the old file (new file: missing)")

    def test_a_placeholder_in_the_old_file_is_never_taken(self):
        decisions = em.plan(
            {"SECRET_KEY": EXAMPLE["SECRET_KEY"], "POSTGRES_PASSWORD": "turboea"}, {}, EXAMPLE
        )
        assert _decision(decisions, "SECRET_KEY").action == "keep"
        assert (
            _decision(decisions, "POSTGRES_PASSWORD").note == "old value is empty or a placeholder"
        )

    def test_an_example_value_in_the_old_file_is_still_carried(self):
        # The old install really ran on localhost; only the NEW file's copy of
        # the example's value means "not edited yet".
        decisions = em.plan({"POSTGRES_HOST": "localhost"}, {}, EXAMPLE)
        assert _decision(decisions, "POSTGRES_HOST").action == "take"

    @pytest.mark.parametrize("key", sorted(em.NEVER_CARRIED))
    def test_destructive_flags_are_never_carried(self, key):
        d = _decision(em.plan({key: "true"}, {key: "false"}, EXAMPLE), key)
        assert d.action == "keep"
        assert "never carried" in d.note
        assert "it was true in the old file" in d.note

    def test_destructive_flag_absent_from_the_new_file_is_skipped(self):
        d = _decision(em.plan({"RESET_DB": "false"}, {}, EXAMPLE), "RESET_DB")
        assert d.action == "skip"
        assert "true" not in d.note.split("(")[0]

    @pytest.mark.parametrize("key", em.DEMO_SWITCHES)
    def test_demo_switches_are_never_carried(self, key):
        d = _decision(em.plan({key: "yes"}, {key: "false"}, EXAMPLE), key)
        assert d.action == "keep"
        assert "turn it on deliberately" in d.note
        assert _decision(em.plan({key: "1"}, {}, EXAMPLE), key).action == "skip"

    @pytest.mark.parametrize("key", ["HOST_PORT", "TURBO_EA_TAG", "NGINX_HTTP_PORT", "COMPOSE_X"])
    def test_docker_settings_are_left_behind(self, key):
        d = _decision(em.plan({key: "8090"}, {}, EXAMPLE), key)
        assert (d.action, d.note) == ("skip", "Docker Compose setting, not read here")

    @pytest.mark.parametrize("host", sorted(em.COMPOSE_HOSTS))
    def test_a_compose_service_host_is_not_carried(self, host):
        d = _decision(em.plan({"POSTGRES_HOST": host}, dict(EXAMPLE), EXAMPLE), "POSTGRES_HOST")
        assert d.action == "keep"
        assert "Compose service name" in d.note

    def test_a_secret_only_in_the_new_file_and_still_a_placeholder_is_flagged(self):
        decisions = em.plan({}, dict(EXAMPLE), EXAMPLE)
        assert "STILL A PLACEHOLDER" in _decision(decisions, "SECRET_KEY").note
        assert "STILL A PLACEHOLDER" in _decision(decisions, "POSTGRES_PASSWORD").note
        assert _decision(decisions, "POSTGRES_HOST").note == "only in the new file"

    def test_notes_never_hold_values(self):
        old = {"SECRET_KEY": "S" * 70, "POSTGRES_PASSWORD": "pw-old-secret"}
        new = {"SECRET_KEY": "T" * 70, "POSTGRES_PASSWORD": "pw-new-secret"}
        for d in em.plan(old, new, EXAMPLE):
            for value in (*old.values(), *new.values()):
                assert value not in d.note

    def test_keys_come_out_sorted(self):
        keys = [d.key for d in em.plan({"B": "1", "A": "2"}, {"C": "3"}, {})]
        assert keys == ["A", "B", "C"]


class TestHelpers:
    @pytest.mark.parametrize(
        ("key", "secret"),
        [
            ("SECRET_KEY", True),
            ("SMTP_PASSWORD", True),
            ("SSO_CLIENT_SECRET", True),
            ("OPS_TOKEN", True),
            ("OPS_PUBLIC_KEY", True),
            ("POSTGRES_HOST", False),
        ],
    )
    def test_is_secret(self, key, secret):
        assert em.is_secret(key) is secret

    @pytest.mark.parametrize(
        ("value", "risky"), [('a"b', True), ("a'b", True), ("a\\b", True), ("ab$", False)]
    )
    def test_risky_characters(self, value, risky):
        assert em.risky_characters(value) is risky


class TestRender:
    def test_substitutes_in_place_and_appends_the_rest(self):
        base = (
            "# head\nSECRET_KEY=placeholder\n# SMTP_HOST=commented\nPOSTGRES_PASSWORD=change-me\n"
        )
        old = {"SECRET_KEY": "real-key", "POSTGRES_PASSWORD": "real-pw", "SMTP_HOST": "mail"}
        decisions = [
            em.Decision("SECRET_KEY", "take", ""),
            em.Decision("POSTGRES_PASSWORD", "keep", ""),
            em.Decision("SMTP_HOST", "take", ""),
        ]
        out = em.render(base, old, decisions, "/opt/turbo-ea/.env")
        assert out == (
            "# head\nSECRET_KEY=real-key\n# SMTP_HOST=commented\nPOSTGRES_PASSWORD=change-me\n"
            "\n# --- Carried over from /opt/turbo-ea/.env ---\nSMTP_HOST=mail\n"
        )

    def test_nothing_to_append_adds_no_section(self):
        out = em.render("A=1\n", {"A": "2"}, [em.Decision("A", "take", "")], "old")
        assert out == "A=2\n"


class TestWrite:
    def test_new_file_is_private(self, tmp_path):
        target = tmp_path / "turbo-ea.env"
        assert em.write_with_backup(target, "A=1\n", tmp_path / "backups") is None
        assert target.read_text() == "A=1\n"
        if os.name == "posix":
            assert stat.S_IMODE(target.stat().st_mode) == 0o600

    def test_existing_file_is_backed_up_and_keeps_its_mode(self, tmp_path):
        target = tmp_path / "turbo-ea.env"
        target.write_text("OLD=1\n")
        os.chmod(target, 0o640)
        backup = em.write_with_backup(target, "NEW=1\n", tmp_path / "backups")
        assert backup is not None and backup.parent == tmp_path / "backups"
        assert backup.read_text() == "OLD=1\n"
        assert target.read_text() == "NEW=1\n"
        assert not (tmp_path / ".turbo-ea.env.new").exists()
        if os.name == "posix":
            assert stat.S_IMODE(backup.stat().st_mode) == 0o600
            assert stat.S_IMODE(target.stat().st_mode) == 0o640
            assert stat.S_IMODE((tmp_path / "backups").stat().st_mode) == 0o700
