"""The boot sequence in ``app.main`` without a database: ``_migrate_and_seed``
over a fake engine and session (reset, fresh, at head, behind head, the
persisted settings and every demo seeder), and ``lifespan`` (the secret-key
gate, the AI auto-configuration and the cancellation of every background
task on shutdown)."""

from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest

from app import main
from app.models import Base

SENTINEL = object()


# ── Fakes ─────────────────────────────────────────────────────────────────


class FakeConn:
    def __init__(self, engine):
        self.engine = engine

    async def run_sync(self, fn):
        if fn == Base.metadata.create_all:
            self.engine.ddl.append("create_all")
            return None
        if fn == main._drop_existing_app_tables:
            self.engine.ddl.append("drop_all")
            return None
        if "has_table" in fn.__code__.co_names:
            return self.engine.has_alembic
        return fn(SENTINEL)  # the stamp / upgrade lambdas, patched below

    async def execute(self, _stmt):
        version = self.engine.version
        return SimpleNamespace(first=lambda: (version,) if version is not None else None)


class FakeEngine:
    def __init__(self, *, has_alembic=False, version=None):
        self.has_alembic = has_alembic
        self.version = version
        self.ddl: list[str] = []

    @asynccontextmanager
    async def begin(self):
        yield FakeConn(self)

    @asynccontextmanager
    async def connect(self):
        yield FakeConn(self)


class FakeSession:
    """Answers every ``scalar_one_or_none`` from a FIFO of scripted rows."""

    def __init__(self, rows):
        self.rows = list(rows)
        self.added: list = []
        self.commits = 0

    async def execute(self, _stmt):
        row = self.rows.pop(0) if self.rows else None
        return SimpleNamespace(scalar_one_or_none=lambda: row)

    def add(self, obj):
        self.added.append(obj)

    async def commit(self):
        self.commits += 1


@pytest.fixture
def boot(monkeypatch):
    """Patch everything ``_migrate_and_seed`` reaches for; returns the knobs."""
    for name in (
        "RESET_DB",
        "SEED_DEMO",
        "SEED_BPM",
        "SEED_PPM",
        "SEED_SECURITY",
        "SEED_NORA",
        "SEED_SAUDI_EA_CATALOG",
        "SEED_DATA_MODELS",
        "RESET_NORA_DEMO",
    ):
        monkeypatch.setattr(main.settings, name, False)
    monkeypatch.setattr(main.settings, "BOOTSTRAP_ADMIN_EMAIL", "")
    monkeypatch.setattr(main.settings, "BOOTSTRAP_ADMIN_PASSWORD", "")
    monkeypatch.setattr(main.settings, "APP_TITLE", "Turbo EA")
    # The fork stamps head with a direct SQL write on the create_all
    # connection (``_stamp_head_direct``) instead of ``command.stamp``.
    stamp, upgrade = AsyncMock(return_value="head123"), MagicMock()
    monkeypatch.setattr(main, "_stamp_head_direct", stamp)
    monkeypatch.setattr(main, "_alembic_upgrade_sync", upgrade)
    monkeypatch.setattr("alembic.config.Config", lambda _path: SimpleNamespace(attributes={}))
    monkeypatch.setattr(
        "alembic.script.ScriptDirectory.from_config",
        classmethod(lambda cls, cfg: SimpleNamespace(get_current_head=lambda: "head123")),
    )
    session = FakeSession([])

    @asynccontextmanager
    async def factory():
        yield session

    monkeypatch.setattr("app.database.async_session", factory)
    patched = {}
    for target in (
        "app.services.seed.seed_metamodel",
        # The fork's NORA steps, which run on every boot.
        "app.services.seed_viewpoints.seed_nora_viewpoints",
        "app.services.seed_nora_presets.seed_nora_presets",
        "app.services.nora_profile.ensure_framework_profile",
        "app.services.extensions.instance_id.ensure_instance_id",
        "app.services.email_backends.runtime.apply_email_settings_to_runtime",
    ):
        patched[target] = AsyncMock() if "runtime" not in target else MagicMock()
        monkeypatch.setattr(target, patched[target])
    # A database that does not use the GovOrg metamodel, unless a test says so.
    for name, value in (("should_run", False), ("ensure_installed", None)):
        target = f"app.services.govorg_metamodel.{name}"
        patched[target] = AsyncMock(return_value=value)
        monkeypatch.setattr(target, patched[target])
    # The fork's extended demo seeder runs under SEED_DEMO; its own tests cover it.
    monkeypatch.setattr(
        "app.services.seed_demo_extended.seed_demo_extended",
        AsyncMock(return_value={"skipped": True}),
    )
    # The sample data models also run under SEED_DEMO; tested below and on their own.
    monkeypatch.setattr(
        "app.services.seed_data_models.seed_sample_data_models",
        AsyncMock(return_value={"skipped": True, "reason": "stubbed"}),
    )
    monkeypatch.setattr(
        "app.services.seed_data_attributes.seed_demo_data_attributes",
        AsyncMock(return_value={"skipped": True, "reason": "stubbed"}),
    )
    init = AsyncMock(return_value=["job-task"])
    monkeypatch.setattr("app.services.extensions.startup.initialize_extensions", init)
    return SimpleNamespace(
        session=session, stamp=stamp, upgrade=upgrade, patched=patched, init=init, mp=monkeypatch
    )


def _engine(monkeypatch, **kw) -> FakeEngine:
    engine = FakeEngine(**kw)
    monkeypatch.setattr(main, "engine", engine)
    return engine


# ── _migrate_and_seed ─────────────────────────────────────────────────────


class TestMigrateAndSeed:
    async def test_reset_drops_recreates_and_stamps(self, boot):
        boot.mp.setattr(main.settings, "RESET_DB", True)
        engine = _engine(boot.mp)
        assert await main._migrate_and_seed("report") == ["job-task"]
        assert engine.ddl == ["drop_all", "create_all"]
        assert boot.stamp.call_count == 1 and boot.upgrade.call_count == 0
        assert boot.patched["app.services.seed.seed_metamodel"].await_count == 1
        assert boot.init.await_args.args == ("report",)

    async def test_a_govorg_database_gets_that_metamodel_and_no_legacy_content(self, boot):
        _engine(boot.mp)
        boot.mp.setattr(main.settings, "SEED_DEMO", True)
        boot.patched["app.services.govorg_metamodel.should_run"].return_value = True
        await main._migrate_and_seed(None)
        seed = boot.patched["app.services.seed.seed_metamodel"]
        assert seed.await_args.kwargs == {"with_types": False}
        assert boot.patched["app.services.govorg_metamodel.ensure_installed"].await_count == 1
        for legacy in (
            "app.services.seed_viewpoints.seed_nora_viewpoints",
            "app.services.seed_nora_presets.seed_nora_presets",
        ):
            assert boot.patched[legacy].await_count == 0
        assert main.settings.SEED_DEMO is False

    @pytest.mark.parametrize(("has_alembic", "version"), [(False, None), (True, None)])
    async def test_a_fresh_database_is_created_and_stamped(self, boot, has_alembic, version):
        engine = _engine(boot.mp, has_alembic=has_alembic, version=version)
        await main._migrate_and_seed(None)
        assert engine.ddl == ["create_all"]
        assert boot.stamp.call_count == 1 and boot.upgrade.call_count == 0

    async def test_at_head_only_creates_new_tables(self, boot):
        engine = _engine(boot.mp, has_alembic=True, version="head123")
        await main._migrate_and_seed(None)
        assert engine.ddl == ["create_all"]
        assert boot.stamp.call_count == 0 and boot.upgrade.call_count == 0

    async def test_behind_head_upgrades_first(self, boot):
        engine = _engine(boot.mp, has_alembic=True, version="old")
        await main._migrate_and_seed(None)
        assert engine.ddl == ["create_all"]
        assert boot.upgrade.call_count == 1 and boot.stamp.call_count == 0

    async def test_a_failed_upgrade_stops_the_boot(self, boot, caplog):
        _engine(boot.mp, has_alembic=True, version="old")
        boot.upgrade.side_effect = RuntimeError("bad migration")
        with caplog.at_level(logging.ERROR), pytest.raises(RuntimeError, match="bad migration"):
            await main._migrate_and_seed(None)
        assert "Alembic migration failed" in caplog.text
        assert boot.init.await_count == 0

    async def test_persisted_settings_reach_the_runtime(self, boot):
        _engine(boot.mp, has_alembic=True, version="head123")
        boot.session.rows = [
            SimpleNamespace(
                email_settings={"smtp_host": "mail"}, general_settings={"app_title": "  ACME EA "}
            )
        ]
        await main._migrate_and_seed(None)
        runtime = boot.patched[
            "app.services.email_backends.runtime.apply_email_settings_to_runtime"
        ]
        assert runtime.call_args.args == ({"smtp_host": "mail"},)
        assert main.settings.APP_TITLE == "ACME EA"

    async def test_demo_seeding_runs_every_seeder_and_creates_the_admin(self, boot, capsys):
        _engine(boot.mp, has_alembic=True, version="head123")
        boot.mp.setattr(main.settings, "SEED_DEMO", True)
        seeders = {
            "app.services.seed_demo.seed_demo_data": {
                "cards": 1,
                "relations": 2,
                "tag_groups": 3,
                "adrs": 4,
                "soaws": 5,
            },
            "app.services.seed_demo_bpm.seed_bpm_demo_data": {"skipped": True, "reason": "done"},
            "app.services.seed_demo_ppm.seed_ppm_demo_data": {
                "status_reports": 1,
                "wbs_items": 2,
                "tasks": 3,
                "budget_lines": 4,
                "cost_lines": 5,
                "risks": 6,
            },
            "app.services.seed_demo_extras.seed_extras_demo_data": {
                "comments": 1,
                "stakeholders": 2,
                "events": 3,
                "diagrams": 4,
                "saved_reports": 5,
                "surveys": 6,
            },
            "app.services.seed_demo_security.seed_security_demo_data": {
                "compliance_findings": 1,
                "analysis_runs": 2,
            },
            "app.services.seed_demo_logos.seed_logo_demo_data": {
                "brand_logos": 1,
                "house_logos": 2,
            },
            "app.services.seed_demo_workspace.seed_workspace_demo_data": {
                "portals": 1,
                "diagram_groups": 2,
                "published_diagrams": 3,
                "card_favorites": 4,
                "diagram_favorites": 5,
            },
            "app.services.seed_demo_collab.seed_collab_demo_data": {
                "threads": 4,
                "replies": 3,
                "mentions": 2,
                "versions": 1,
            },
        }
        mocks = {t: AsyncMock(return_value=r) for t, r in seeders.items()}
        for target, mock in mocks.items():
            boot.mp.setattr(target, mock)
        # rows: settings (none) · admin lookup (none → created) · PPM settings row
        ppm_row = SimpleNamespace(general_settings={})
        boot.session.rows = [None, None, ppm_row]

        await main._migrate_and_seed(None)

        assert all(m.await_count == 1 for m in mocks.values())
        admin = next(o for o in boot.session.added if getattr(o, "email", None))
        assert admin.email == "admin@turboea.demo" and admin.role == "admin"
        assert ppm_row.general_settings == {"ppmEnabled": True}
        out = capsys.readouterr().out
        assert "[seed_demo] Seeded 1 cards, 2 relations" in out
        assert "[seed_bpm] Skipped: done" in out
        assert "[seed_ppm] Enabled PPM module" in out
        assert "[seed] Created demo admin user" in out
        assert "[seed_workspace] Seeded 1 web portals" in out
        assert "[seed_collab] Seeded 4 discussion threads, 3 replies, 2 mentions, 1 versions" in out

    async def test_bpm_only_seeding_keeps_an_existing_admin(self, boot, capsys):
        _engine(boot.mp, has_alembic=True, version="head123")
        boot.mp.setattr(main.settings, "SEED_BPM", True)
        bpm = AsyncMock(
            return_value={
                "cards": 1,
                "relations": 2,
                "diagrams": 3,
                "elements": 4,
                "assessments": 5,
            }
        )
        boot.mp.setattr("app.services.seed_demo_bpm.seed_bpm_demo_data", bpm)
        boot.session.rows = [None, "an-admin-id"]
        await main._migrate_and_seed(None)
        assert bpm.await_count == 1 and boot.session.added == []
        assert "[seed_bpm] Seeded 1 processes" in capsys.readouterr().out

    async def test_a_skipped_collaboration_seed_says_why(self, boot, capsys):
        _engine(boot.mp, has_alembic=True, version="head123")
        boot.mp.setattr(main.settings, "SEED_DEMO", True)
        skipped = {"skipped": True, "reason": "demo decisions not found"}
        for target in (
            "app.services.seed_demo.seed_demo_data",
            "app.services.seed_demo_bpm.seed_bpm_demo_data",
            "app.services.seed_demo_ppm.seed_ppm_demo_data",
            "app.services.seed_demo_extras.seed_extras_demo_data",
            "app.services.seed_demo_security.seed_security_demo_data",
            "app.services.seed_demo_logos.seed_logo_demo_data",
            "app.services.seed_demo_workspace.seed_workspace_demo_data",
        ):
            boot.mp.setattr(target, AsyncMock(return_value={"skipped": True, "reason": "done"}))
        collab = AsyncMock(return_value=skipped)
        boot.mp.setattr("app.services.seed_demo_collab.seed_collab_demo_data", collab)
        boot.session.rows = [None, "an-admin-id"]
        await main._migrate_and_seed(None)
        assert collab.await_count == 1
        out = capsys.readouterr().out
        assert "[seed_collab] Skipped: demo decisions not found" in out
        assert "[seed_collab] Seeded" not in out

    async def test_the_saudi_catalog_flag_installs_it_on_the_boot_session(self, boot, capsys):
        _engine(boot.mp, has_alembic=True, version="head123")
        boot.mp.setattr(main.settings, "SEED_SAUDI_EA_CATALOG", True)
        once = AsyncMock(
            return_value={
                "loaded": True,
                "principles": 22,
                "standards": 36,
                "principle_standard_links": 70,
                "authoritative_sources": 55,
            }
        )
        boot.mp.setattr("app.services.seed_saudi_ea_catalog.seed_saudi_ea_catalog_once", once)
        commits = boot.session.commits
        await main._migrate_and_seed(None)
        assert once.await_args.args == (boot.session,)
        assert boot.session.commits > commits
        out = capsys.readouterr().out
        assert (
            "[seed_saudi_ea_catalog] Installed 22 principles, 36 standards, "
            "70 principle links, 55 authoritative sources\n"
        ) in out

    async def test_an_installed_saudi_catalog_says_it_skipped(self, boot, capsys):
        _engine(boot.mp, has_alembic=True, version="head123")
        boot.mp.setattr(main.settings, "SEED_SAUDI_EA_CATALOG", True)
        once = AsyncMock(return_value={"skipped": True, "reason": "already there"})
        boot.mp.setattr("app.services.seed_saudi_ea_catalog.seed_saudi_ea_catalog_once", once)
        await main._migrate_and_seed(None)
        out = capsys.readouterr().out
        assert "[seed_saudi_ea_catalog] Skipped: already there\n" in out
        assert "Installed" not in out

    @pytest.mark.parametrize("flag", ["SEED_DATA_MODELS", "SEED_DEMO"])
    async def test_sample_data_models_install_on_the_boot_session(self, boot, capsys, flag):
        _engine(boot.mp, has_alembic=True, version="head123")
        boot.mp.setattr(main.settings, flag, True)
        for target in (
            "app.services.seed_demo.seed_demo_data",
            "app.services.seed_demo_bpm.seed_bpm_demo_data",
            "app.services.seed_demo_ppm.seed_ppm_demo_data",
            "app.services.seed_demo_extras.seed_extras_demo_data",
            "app.services.seed_demo_security.seed_security_demo_data",
            "app.services.seed_demo_logos.seed_logo_demo_data",
            "app.services.seed_demo_workspace.seed_workspace_demo_data",
            "app.services.seed_demo_collab.seed_collab_demo_data",
        ):
            boot.mp.setattr(target, AsyncMock(return_value={"skipped": True, "reason": "done"}))
        boot.session.rows = [None, "an-admin-id"]
        seed = AsyncMock(return_value={"skipped": False, "created": ["A", "B", "C"]})
        boot.mp.setattr("app.services.seed_data_models.seed_sample_data_models", seed)
        commits = boot.session.commits
        await main._migrate_and_seed(None)
        assert seed.await_args.args == (boot.session,)
        assert boot.session.commits > commits
        assert "[seed_data_models] Installed 3 sample data models\n" in capsys.readouterr().out

    async def test_sample_data_models_are_not_seeded_without_a_flag(self, boot):
        _engine(boot.mp, has_alembic=True, version="head123")
        seed = AsyncMock(return_value={"skipped": False, "created": []})
        boot.mp.setattr("app.services.seed_data_models.seed_sample_data_models", seed)
        await main._migrate_and_seed(None)
        assert seed.await_count == 0

    async def test_seeded_data_models_say_they_skipped(self, boot, capsys):
        _engine(boot.mp, has_alembic=True, version="head123")
        boot.mp.setattr(main.settings, "SEED_DATA_MODELS", True)
        seed = AsyncMock(return_value={"skipped": True, "reason": "already seeded"})
        boot.mp.setattr("app.services.seed_data_models.seed_sample_data_models", seed)
        await main._migrate_and_seed(None)
        out = capsys.readouterr().out
        assert "[seed_data_models] Skipped: already seeded\n" in out
        assert "Installed" not in out

    async def test_failing_sample_data_models_do_not_stop_the_boot(self, boot, caplog):
        _engine(boot.mp, has_alembic=True, version="head123")
        boot.mp.setattr(main.settings, "SEED_DATA_MODELS", True)
        seed = AsyncMock(side_effect=RuntimeError("bad sample"))
        boot.mp.setattr("app.services.seed_data_models.seed_sample_data_models", seed)
        with caplog.at_level(logging.ERROR):
            await main._migrate_and_seed(None)
        assert "[seed_data_models] FAILED: bad sample" in caplog.text

    async def test_data_attributes_are_seeded_beside_the_data_models(self, boot, capsys):
        _engine(boot.mp, has_alembic=True, version="head123")
        boot.mp.setattr(main.settings, "SEED_DATA_MODELS", True)
        seed = AsyncMock(
            return_value={"skipped": False, "cards_created": 76, "links_created": 76, "objects": 15}
        )
        boot.mp.setattr("app.services.seed_data_attributes.seed_demo_data_attributes", seed)
        commits = boot.session.commits
        await main._migrate_and_seed(None)
        assert seed.await_args.args == (boot.session,)
        assert boot.session.commits > commits
        assert (
            "[seed_data_attributes] Added 76 data attributes, 76 links to 15 data objects\n"
            in capsys.readouterr().out
        )

    async def test_data_attributes_are_seeded_after_the_demo_cards(self, boot):
        # On a fresh database the demo Data Objects only exist once seed_demo
        # has run: an attribute seeder ahead of it found none and skipped.
        _engine(boot.mp, has_alembic=True, version="head123")
        boot.mp.setattr(main.settings, "SEED_DEMO", True)
        order: list[str] = []

        def recorder(name, result):
            async def _call(*_a, **_k):
                order.append(name)
                return result

            return _call

        boot.mp.setattr(
            "app.services.seed_demo.seed_demo_data",
            recorder("demo", {"skipped": True, "reason": "done"}),
        )
        for target in (
            "app.services.seed_demo_bpm.seed_bpm_demo_data",
            "app.services.seed_demo_ppm.seed_ppm_demo_data",
            "app.services.seed_demo_extras.seed_extras_demo_data",
            "app.services.seed_demo_security.seed_security_demo_data",
            "app.services.seed_demo_logos.seed_logo_demo_data",
            "app.services.seed_demo_workspace.seed_workspace_demo_data",
            "app.services.seed_demo_collab.seed_collab_demo_data",
        ):
            boot.mp.setattr(target, AsyncMock(return_value={"skipped": True, "reason": "done"}))
        boot.session.rows = [None, "an-admin-id"]
        boot.mp.setattr(
            "app.services.seed_data_attributes.seed_demo_data_attributes",
            recorder("attributes", {"skipped": True, "reason": "x"}),
        )
        await main._migrate_and_seed(None)
        assert order == ["demo", "attributes"]

    async def test_data_attributes_are_not_seeded_without_a_flag(self, boot):
        _engine(boot.mp, has_alembic=True, version="head123")
        seed = AsyncMock(return_value={"skipped": True, "reason": "x"})
        boot.mp.setattr("app.services.seed_data_attributes.seed_demo_data_attributes", seed)
        await main._migrate_and_seed(None)
        assert seed.await_count == 0

    async def test_seeded_data_attributes_say_they_skipped(self, boot, capsys):
        _engine(boot.mp, has_alembic=True, version="head123")
        boot.mp.setattr(main.settings, "SEED_DATA_MODELS", True)
        seed = AsyncMock(return_value={"skipped": True, "reason": "already seeded"})
        boot.mp.setattr("app.services.seed_data_attributes.seed_demo_data_attributes", seed)
        await main._migrate_and_seed(None)
        out = capsys.readouterr().out
        assert "[seed_data_attributes] Skipped: already seeded\n" in out
        assert "Added" not in out

    async def test_failing_data_attributes_do_not_stop_the_boot(self, boot, caplog):
        _engine(boot.mp, has_alembic=True, version="head123")
        boot.mp.setattr(main.settings, "SEED_DATA_MODELS", True)
        seed = AsyncMock(side_effect=RuntimeError("bad attribute"))
        boot.mp.setattr("app.services.seed_data_attributes.seed_demo_data_attributes", seed)
        with caplog.at_level(logging.ERROR):
            await main._migrate_and_seed(None)
        assert "[seed_data_attributes] FAILED: bad attribute" in caplog.text
        assert boot.init.await_count == 1

    async def test_a_failing_saudi_catalog_does_not_stop_the_boot(self, boot, caplog):
        _engine(boot.mp, has_alembic=True, version="head123")
        boot.mp.setattr(main.settings, "SEED_SAUDI_EA_CATALOG", True)
        once = AsyncMock(side_effect=RuntimeError("bad json"))
        boot.mp.setattr("app.services.seed_saudi_ea_catalog.seed_saudi_ea_catalog_once", once)
        with caplog.at_level(logging.ERROR):
            await main._migrate_and_seed(None)
        assert "[seed_saudi_ea_catalog] FAILED: bad json" in caplog.text
        assert boot.init.await_count == 1

    async def test_the_saudi_catalog_is_not_installed_without_its_flag(self, boot):
        _engine(boot.mp, has_alembic=True, version="head123")
        once = AsyncMock()
        boot.mp.setattr("app.services.seed_saudi_ea_catalog.seed_saudi_ea_catalog_once", once)
        await main._migrate_and_seed(None)
        assert once.await_count == 0

    async def test_a_collaboration_skip_without_a_reason_says_unknown(self, boot, capsys):
        _engine(boot.mp, has_alembic=True, version="head123")
        boot.mp.setattr(main.settings, "SEED_DEMO", True)
        for target in (
            "app.services.seed_demo.seed_demo_data",
            "app.services.seed_demo_bpm.seed_bpm_demo_data",
            "app.services.seed_demo_ppm.seed_ppm_demo_data",
            "app.services.seed_demo_extras.seed_extras_demo_data",
            "app.services.seed_demo_security.seed_security_demo_data",
            "app.services.seed_demo_logos.seed_logo_demo_data",
            "app.services.seed_demo_workspace.seed_workspace_demo_data",
        ):
            boot.mp.setattr(target, AsyncMock(return_value={"skipped": True, "reason": "done"}))
        collab = AsyncMock(return_value={"skipped": True})
        boot.mp.setattr("app.services.seed_demo_collab.seed_collab_demo_data", collab)
        boot.session.rows = [None, "an-admin-id"]
        await main._migrate_and_seed(None)
        # the seeder runs on the boot's own session
        assert collab.await_args.args == (boot.session,)
        out = capsys.readouterr().out
        assert "[seed_collab] Skipped: unknown\n" in out


# ── lifespan ──────────────────────────────────────────────────────────────


@pytest.fixture
async def quiet_lifespan(monkeypatch):
    """Every long-running piece of the lifespan replaced by a parked task."""
    monkeypatch.setattr(main.settings, "SECRET_KEY", "a-strong-secret-key-of-32-chars!!")
    monkeypatch.setattr(main.settings, "AI_AUTO_CONFIGURE", False)
    cancelled: list[str] = []

    def parked(name):
        async def _run():
            try:
                await asyncio.Event().wait()
            except asyncio.CancelledError:
                cancelled.append(name)
                raise

        return _run

    @asynccontextmanager
    async def no_lock(_engine):
        yield

    monkeypatch.setattr(main, "startup_lock", no_lock)
    ext_task = asyncio.create_task(parked("extension-job")())
    monkeypatch.setattr(main, "_migrate_and_seed", AsyncMock(return_value=[ext_task]))
    monkeypatch.setattr(main, "_ensure_initial_kpi_snapshot", AsyncMock())
    monkeypatch.setattr(main, "_auto_configure_ai", AsyncMock())
    mark_interrupted = AsyncMock()
    monkeypatch.setattr(main, "_mark_interrupted_translation_jobs", mark_interrupted)
    for name in (
        "_purge_archived_cards_loop",
        "_purge_mutation_batches_loop",
        "_purge_document_images_loop",
        "_purge_audit_log_loop",
        "_kpi_snapshot_loop",
        "_promote_recurring_tasks_loop",
        "_license_refresh_loop",
        "_update_check_loop",
        "_extension_store_check_loop",
        "_ops_access_maintenance_loop",
        "_relation_lifecycle_sweep_loop",
        "_ensure_ollama_model",
    ):
        monkeypatch.setattr(main, name, parked(name))
    one_shots = {
        "_one_shot_data_quality_rescore": AsyncMock(),
        "_one_shot_upgrade_announcement": AsyncMock(),
    }
    for name, mock in one_shots.items():
        monkeypatch.setattr(main, name, mock)
    return SimpleNamespace(
        cancelled=cancelled,
        one_shots=one_shots,
        mp=monkeypatch,
        mark_interrupted=mark_interrupted,
    )


class TestLifespan:
    async def test_marks_interrupted_translation_jobs_once_at_startup(self, quiet_lifespan):
        async with main.lifespan(main.app):
            quiet_lifespan.mark_interrupted.assert_awaited_once_with()

    async def test_starts_every_task_and_cancels_them_on_shutdown(self, quiet_lifespan):
        async with main.lifespan(main.app):
            await asyncio.sleep(0)  # let the one-shot tasks run
        assert sorted(quiet_lifespan.cancelled) == [
            "_extension_store_check_loop",
            "_kpi_snapshot_loop",
            "_license_refresh_loop",
            "_ops_access_maintenance_loop",
            "_promote_recurring_tasks_loop",
            "_purge_archived_cards_loop",
            "_purge_audit_log_loop",
            "_purge_document_images_loop",
            "_purge_mutation_batches_loop",
            "_relation_lifecycle_sweep_loop",
            "_update_check_loop",
            "extension-job",
        ]
        assert all(m.await_count == 1 for m in quiet_lifespan.one_shots.values())
        assert main._auto_configure_ai.await_count == 0

    async def test_ai_auto_configuration_runs_and_the_pull_is_cancelled(self, quiet_lifespan):
        quiet_lifespan.mp.setattr(main.settings, "AI_AUTO_CONFIGURE", True)
        async with main.lifespan(main.app):
            pass
        assert main._auto_configure_ai.await_count == 1
        assert "_ensure_ollama_model" in quiet_lifespan.cancelled

    async def test_the_default_secret_key_is_refused_outside_development(self, quiet_lifespan):
        quiet_lifespan.mp.setattr(
            main.settings, "SECRET_KEY", next(iter(main._DEFAULT_SECRET_KEYS))
        )
        quiet_lifespan.mp.setattr(main.settings, "ENVIRONMENT", "production")
        with pytest.raises(RuntimeError, match="SECRET_KEY must be set"):
            async with main.lifespan(main.app):
                pass
        assert main._migrate_and_seed.await_count == 0

    async def test_the_default_secret_key_only_warns_in_development(self, quiet_lifespan, caplog):
        quiet_lifespan.mp.setattr(
            main.settings, "SECRET_KEY", next(iter(main._DEFAULT_SECRET_KEYS))
        )
        quiet_lifespan.mp.setattr(main.settings, "ENVIRONMENT", "development")
        with caplog.at_level(logging.WARNING):
            async with main.lifespan(main.app):
                pass
        assert "Using default SECRET_KEY" in caplog.text
        assert main._migrate_and_seed.await_count == 1


# ── Bootstrap administrator ───────────────────────────────────────────────


class TestBootstrapAdministrator:
    """Start-up names the outcome of the bootstrap, so an operator whose
    configured credentials are ignored (a database that already has an
    administrator) is told why and what to run instead."""

    async def _boot(self, boot, outcome, *, email="admin@example.org", password="Secret1234"):
        from app.services import admin_access

        _engine(boot.mp, has_alembic=True, version="head123")
        boot.mp.setattr(main.settings, "BOOTSTRAP_ADMIN_EMAIL", email)
        boot.mp.setattr(main.settings, "BOOTSTRAP_ADMIN_PASSWORD", password)
        ensure = AsyncMock(return_value=outcome)
        boot.mp.setattr(admin_access, "ensure_bootstrap_admin", ensure)
        await main._migrate_and_seed(None)
        return ensure

    async def test_passes_the_configured_credentials(self, boot):
        from app.services.admin_access import BootstrapOutcome

        ensure = await self._boot(boot, BootstrapOutcome.CREATED)
        assert ensure.await_args.args[1:] == ("admin@example.org", "Secret1234")

    async def test_a_created_administrator_is_logged(self, boot, caplog):
        from app.services.admin_access import BootstrapOutcome

        with caplog.at_level(logging.INFO):
            await self._boot(boot, BootstrapOutcome.CREATED)
        assert "Created configured bootstrap administrator" in caplog.text
        assert "ignored" not in caplog.text

    async def test_an_ignored_password_is_a_warning_naming_the_recovery_command(self, boot, caplog):
        from app.services.admin_access import BootstrapOutcome

        with caplog.at_level(logging.INFO):
            await self._boot(boot, BootstrapOutcome.ADMIN_EXISTS)
        warnings = [r for r in caplog.records if r.levelno == logging.WARNING]
        assert len(warnings) == 1
        assert "an administrator already exists" in warnings[0].getMessage()
        assert "reset-admin-password" in warnings[0].getMessage()
        assert "Secret1234" not in caplog.text

    async def test_an_email_alone_left_in_place_stays_quiet(self, boot, caplog):
        from app.services.admin_access import BootstrapOutcome

        with caplog.at_level(logging.INFO):
            await self._boot(boot, BootstrapOutcome.ADMIN_EXISTS, password="")
        assert "ignored" not in caplog.text
        assert "Created configured" not in caplog.text

    async def test_nothing_configured_skips_the_bootstrap(self, boot):
        from app.services.admin_access import BootstrapOutcome

        ensure = await self._boot(boot, BootstrapOutcome.CREATED, email="", password="")
        assert ensure.await_count == 0
