"""The configuration check run before every bare-metal start
(``python -m app.cli check-config``, ``app/services/install_check.py``).

Pure checks only; the database half is in
``tests/services/test_install_check_database.py``."""

from __future__ import annotations

import os
from pathlib import Path
from types import SimpleNamespace

import pytest

from app.config import _DEFAULT_SECRET_KEYS
from app.services import install_check as ic

BACKEND_DIR = Path(__file__).resolve().parents[2]
GOOD_KEY = "k" * 64


def _settings(**overrides) -> SimpleNamespace:
    values = dict(
        ENVIRONMENT="production",
        SECRET_KEY=GOOD_KEY,
        POSTGRES_PASSWORD="a-real-database-password",
        POSTGRES_SSLMODE="prefer",
        POSTGRES_SSLROOTCERT="",
        POSTGRES_PORT="5432",
        POSTGRES_HOST="localhost",
        POSTGRES_USER="turboea",
        POSTGRES_DB="turboea",
        ALLOWED_ORIGINS=["https://ea.example.org"],
        BOOTSTRAP_ADMIN_EMAIL="",
        BOOTSTRAP_ADMIN_PASSWORD="",
        RESET_DB=False,
        RESET_NORA_DEMO=False,
        SEED_DEMO=False,
        SEED_BPM=False,
        SEED_PPM=False,
        SEED_SECURITY=False,
        SEED_NORA=False,
        SEED_PROFILE="nora",
        AI_AUTO_CONFIGURE=False,
    )
    values.update(overrides)
    return SimpleNamespace(**values)


def _by_name(checks, name):
    return [c for c in checks if c.name == name]


def _levels(checks, name):
    return [c.level for c in _by_name(checks, name)]


class TestACleanConfiguration:
    def test_passes_with_no_warning(self):
        checks = ic.check_settings(_settings())
        assert not ic.failed(checks)
        assert {c.level for c in checks} == {ic.OK}

    def test_names_the_profile(self):
        assert _by_name(ic.check_settings(_settings()), "SEED_PROFILE")[0].message == "nora"


class TestSecretKey:
    @pytest.mark.parametrize("value", _DEFAULT_SECRET_KEYS)
    def test_every_known_placeholder_fails_whatever_its_length(self, value):
        checks = ic.check_settings(_settings(SECRET_KEY=value))
        assert _levels(checks, "SECRET_KEY") == [ic.FAIL]
        assert ic.failed(checks)

    def test_the_example_placeholder_is_long_and_still_fails(self):
        # The case that looked fine to a length check: 77 characters.
        example = "changeme_generate_with_python_c_import_secrets_print_secrets_token_urlsafe_64"
        assert len(example) == 77
        assert _levels(ic.check_settings(_settings(SECRET_KEY=example)), "SECRET_KEY") == [ic.FAIL]

    @pytest.mark.parametrize("value", ["changeme-later-please-0123456789abcdef", "Change-Me-xyz"])
    def test_a_changeme_variant_fails(self, value):
        assert _levels(ic.check_settings(_settings(SECRET_KEY=value)), "SECRET_KEY") == [ic.FAIL]

    def test_empty_fails(self):
        check = _by_name(ic.check_settings(_settings(SECRET_KEY="")), "SECRET_KEY")[0]
        assert (check.level, check.message) == (ic.FAIL, "empty")

    def test_short_warns(self):
        check = _by_name(ic.check_settings(_settings(SECRET_KEY="x" * 31)), "SECRET_KEY")[0]
        assert check.level == ic.WARN
        assert "31 characters" in check.message

    def test_exactly_the_minimum_passes(self):
        checks = ic.check_settings(_settings(SECRET_KEY="x" * ic.MIN_SECRET_KEY_LENGTH))
        assert _levels(checks, "SECRET_KEY") == [ic.OK]

    def test_the_key_itself_is_never_printed(self):
        secret = "s3cr3t-" + "q" * 60
        for check in ic.check_settings(_settings(SECRET_KEY=secret)):
            assert secret not in check.message


class TestDatabasePassword:
    @pytest.mark.parametrize(
        "value", ["", "change-me", "CHANGEME", "replace-with-a-strong-password", " password "]
    )
    def test_placeholders_fail(self, value):
        checks = ic.check_settings(_settings(POSTGRES_PASSWORD=value))
        assert _levels(checks, "POSTGRES_PASSWORD") == [ic.FAIL]

    def test_the_code_default_warns(self):
        checks = ic.check_settings(_settings(POSTGRES_PASSWORD="turboea"))
        assert _levels(checks, "POSTGRES_PASSWORD") == [ic.WARN]
        assert not ic.failed(checks)

    def test_a_real_password_is_reported_without_its_value(self):
        check = _by_name(
            ic.check_settings(_settings(POSTGRES_PASSWORD="Xyz-very-private")), "POSTGRES_PASSWORD"
        )[0]
        assert (check.level, check.message) == (ic.OK, "set")


class TestOrigins:
    @pytest.mark.parametrize(
        "origin",
        [
            "https://ea.example.org",
            "http://192.0.2.10:8090",
            "http://[2001:db8::10]:8090",
            "http://localhost:8920",
        ],
    )
    def test_complete_origins_pass(self, origin):
        checks = ic.check_settings(_settings(ALLOWED_ORIGINS=[origin]))
        assert _levels(checks, "ALLOWED_ORIGINS") == [ic.OK]

    @pytest.mark.parametrize(
        "origin",
        ["https://ea.example.org/", "192.0.2.10:8090", "http://192.0.2.10:8090/app", "ftp://x"],
    )
    def test_incomplete_or_pathed_origins_fail(self, origin):
        checks = ic.check_settings(_settings(ALLOWED_ORIGINS=[origin]))
        assert _levels(checks, "ALLOWED_ORIGINS") == [ic.FAIL]
        assert origin in _by_name(checks, "ALLOWED_ORIGINS")[0].message

    def test_wildcard_fails(self):
        checks = ic.check_settings(_settings(ALLOWED_ORIGINS=["*"]))
        assert _levels(checks, "ALLOWED_ORIGINS") == [ic.FAIL]

    def test_empty_fails(self):
        checks = ic.check_settings(_settings(ALLOWED_ORIGINS=["", ""]))
        assert _by_name(checks, "ALLOWED_ORIGINS")[0].message == "empty"

    def test_ok_lists_every_origin(self):
        both = ["https://ea.example.org", "http://192.0.2.10:8090"]
        check = _by_name(ic.check_settings(_settings(ALLOWED_ORIGINS=both)), "ALLOWED_ORIGINS")
        assert check[0].message == ", ".join(both)


class TestBootstrapAdministrator:
    def test_none_configured_adds_no_line(self):
        assert _by_name(ic.check_settings(_settings()), "TURBO_EA_BOOTSTRAP_ADMIN") == []

    @pytest.mark.parametrize(
        ("email", "password", "missing"),
        [("admin@example.org", "", "PASSWORD"), ("", "GoodPassword42", "EMAIL")],
    )
    def test_half_configured_fails_naming_the_missing_one(self, email, password, missing):
        checks = ic.check_settings(
            _settings(BOOTSTRAP_ADMIN_EMAIL=email, BOOTSTRAP_ADMIN_PASSWORD=password)
        )
        check = _by_name(checks, "TURBO_EA_BOOTSTRAP_ADMIN")[0]
        assert check.level == ic.FAIL
        assert f"TURBO_EA_BOOTSTRAP_ADMIN_{missing}" in check.message

    def test_a_weak_password_fails_with_the_app_rules(self):
        checks = ic.check_settings(
            _settings(BOOTSTRAP_ADMIN_EMAIL="admin@example.org", BOOTSTRAP_ADMIN_PASSWORD="short")
        )
        check = _by_name(checks, "TURBO_EA_BOOTSTRAP_ADMIN")[0]
        assert check.level == ic.FAIL
        assert "short" not in check.message

    def test_a_valid_pair_warns_to_empty_it_later(self):
        checks = ic.check_settings(
            _settings(
                BOOTSTRAP_ADMIN_EMAIL="admin@example.org", BOOTSTRAP_ADMIN_PASSWORD="GoodPassword42"
            )
        )
        check = _by_name(checks, "TURBO_EA_BOOTSTRAP_ADMIN")[0]
        assert check.level == ic.WARN
        assert "no administrator" in check.message
        assert "GoodPassword42" not in check.message


class TestFlags:
    def test_reset_db_fails(self):
        checks = ic.check_settings(_settings(RESET_DB=True))
        assert _levels(checks, "RESET_DB") == [ic.FAIL]

    def test_reset_nora_demo_with_seed_nora_warns_it_runs_every_start(self):
        checks = ic.check_settings(_settings(RESET_NORA_DEMO=True, SEED_NORA=True))
        check = _by_name(checks, "RESET_NORA_DEMO")[0]
        assert check.level == ic.WARN
        assert "every start" in check.message

    def test_reset_nora_demo_alone_has_no_effect(self):
        check = _by_name(ic.check_settings(_settings(RESET_NORA_DEMO=True)), "RESET_NORA_DEMO")[0]
        assert "no effect" in check.message

    def test_demo_switches_are_named(self):
        checks = ic.check_settings(_settings(SEED_NORA=True, SEED_SECURITY=True))
        check = _by_name(checks, "SEED_*")[0]
        assert check.level == ic.WARN
        assert check.message.startswith("SEED_SECURITY, SEED_NORA ")

    def test_an_unknown_profile_fails(self):
        for profile in ("togaf", "govorg"):
            checks = ic.check_settings(_settings(SEED_PROFILE=profile))
            assert _levels(checks, "SEED_PROFILE") == [ic.OK]
        checks = ic.check_settings(_settings(SEED_PROFILE="zachman"))
        assert _levels(checks, "SEED_PROFILE") == [ic.FAIL]

    def test_profile_is_case_and_space_insensitive(self):
        checks = ic.check_settings(_settings(SEED_PROFILE=" TOGAF "))
        assert _by_name(checks, "SEED_PROFILE")[0].message == "togaf"

    def test_development_warns(self):
        checks = ic.check_settings(_settings(ENVIRONMENT="development"))
        assert _levels(checks, "ENVIRONMENT") == [ic.WARN]

    def test_ai_auto_configure_warns(self):
        assert _levels(
            ic.check_settings(_settings(AI_AUTO_CONFIGURE=True)), "AI_AUTO_CONFIGURE"
        ) == [ic.WARN]

    def test_bad_ssl_mode_and_port_fail(self):
        checks = ic.check_settings(_settings(POSTGRES_SSLMODE="on", POSTGRES_PORT="5432x"))
        assert _levels(checks, "POSTGRES_SSLMODE") == [ic.FAIL]
        assert _levels(checks, "POSTGRES_PORT") == [ic.FAIL]

    def test_unreadable_root_cert_fails(self, tmp_path):
        missing = tmp_path / "nope.pem"
        checks = ic.check_settings(_settings(POSTGRES_SSLROOTCERT=str(missing)))
        assert _levels(checks, "POSTGRES_SSLROOTCERT") == [ic.FAIL]

    def test_readable_root_cert_passes(self, tmp_path):
        cert = tmp_path / "ca.pem"
        cert.write_text("x")
        assert (
            _by_name(
                ic.check_settings(_settings(POSTGRES_SSLROOTCERT=str(cert))), "POSTGRES_SSLROOTCERT"
            )
            == []
        )


class TestRuntime:
    def test_accessible_home_and_writable_data(self, tmp_path):
        (tmp_path / "data").mkdir()
        checks = ic.check_runtime(home=tmp_path, data_dir=tmp_path / "data")
        assert [c.level for c in checks] == [ic.OK, ic.OK]

    def test_home_from_the_environment(self, tmp_path, monkeypatch):
        monkeypatch.setenv("HOME", str(tmp_path))
        (tmp_path / "data").mkdir()
        check = ic.check_runtime(data_dir=tmp_path / "data")[0]
        assert (check.level, check.message) == (ic.OK, str(tmp_path))

    def test_missing_home_fails(self, tmp_path):
        (tmp_path / "data").mkdir()
        checks = ic.check_runtime(home=tmp_path / "absent", data_dir=tmp_path / "data")
        assert _levels(checks, "HOME") == [ic.FAIL]

    def test_unreadable_home_names_the_service_setting(self, tmp_path, monkeypatch):
        # ProtectHome= makes /home/<account> raise EACCES, not "missing".
        real_exists = Path.exists

        def exists(self):
            if self.name == ".postgresql":
                raise PermissionError(13, "Permission denied", str(self))
            return real_exists(self)

        monkeypatch.setattr(Path, "exists", exists)
        (tmp_path / "data").mkdir()
        check = ic.check_runtime(home=tmp_path, data_dir=tmp_path / "data")[0]
        assert check.level == ic.FAIL
        assert "HOME=/opt/turbo-ea" in check.message

    def test_missing_data_folder_fails(self, tmp_path):
        checks = ic.check_runtime(home=tmp_path, data_dir=tmp_path / "data")
        assert _levels(checks, "data") == [ic.FAIL]

    def test_failed_is_true_only_with_a_failure(self):
        assert not ic.failed([ic.Check(ic.WARN, "x", "y"), ic.Check(ic.OK, "x", "y")])
        assert ic.failed([ic.Check(ic.OK, "x", "y"), ic.Check(ic.FAIL, "x", "y")])


def _named(name: str, base=Exception):
    return type(name, (base,), {})


class TestConnectionErrors:
    @pytest.mark.parametrize(
        "kind", ["InvalidPasswordError", "InvalidAuthorizationSpecificationError"]
    )
    def test_authentication(self, kind):
        check = ic.classify_connection_error(_named(kind)("x"), _settings())
        assert check.level == ic.FAIL
        assert "authentication failed for role 'turboea' at localhost:5432" in check.message
        assert "rather than resetting" in check.message

    def test_missing_database(self):
        check = ic.classify_connection_error(_named("InvalidCatalogNameError")("x"), _settings())
        assert "database 'turboea' does not exist" in check.message

    def test_unreadable_file_is_not_a_password_problem(self):
        exc = PermissionError(13, "Permission denied", "/home/turboea/.postgresql/postgresql.key")
        check = ic.classify_connection_error(exc, _settings())
        assert "/home/turboea/.postgresql/postgresql.key" in check.message
        assert "not a password or TLS problem" in check.message

    @pytest.mark.parametrize("exc", [ConnectionRefusedError(), TimeoutError(), OSError("x")])
    def test_unreachable(self, exc):
        check = ic.classify_connection_error(exc, _settings())
        assert "cannot reach PostgreSQL at localhost:5432" in check.message

    def test_unwraps_sqlalchemy_style_wrappers(self):
        inner = _named("InvalidPasswordError")("x")
        wrapper = RuntimeError("wrapped")
        wrapper.orig = inner
        outer = ValueError("outer")
        outer.__cause__ = wrapper
        assert "authentication failed" in ic.classify_connection_error(outer, _settings()).message

    def test_anything_else_is_named(self):
        check = ic.classify_connection_error(_named("WeirdError")("boom"), _settings())
        assert check.message == "connection failed: WeirdError: boom"


class TestSchemaRevision:
    def _scripts(self):
        return ic._scripts(BACKEND_DIR)

    def test_empty_database(self):
        assert ic.schema_check(None, BACKEND_DIR).message.startswith("empty database")

    def test_at_head(self):
        head = self._scripts().get_current_head()
        check = ic.schema_check(head, BACKEND_DIR)
        assert (check.level, check.message) == (ic.OK, f"at revision {head}, matching this code")

    def test_behind_head_warns_to_back_up(self):
        revisions = list(self._scripts().walk_revisions())
        older = revisions[1].revision
        check = ic.schema_check(older, BACKEND_DIR)
        assert check.level == ic.WARN
        assert "back it up first" in check.message
        assert ic.schema_needs_upgrade([check])

    def test_unknown_revision_fails_as_newer_code(self):
        check = ic.schema_check("ffffffffffff_from_the_future", BACKEND_DIR)
        assert check.level == ic.FAIL
        assert "newer code already upgraded" in check.message
        assert not ic.schema_needs_upgrade([check])


def test_no_check_message_leaks_the_environment_password(monkeypatch):
    value = os.urandom(8).hex()
    overrides = {"POSTGRES_PASSWORD": value}
    overrides["SECRET_KEY"] = value * 8
    checks = ic.check_settings(_settings(**overrides))
    assert all(value not in c.message for c in checks)
