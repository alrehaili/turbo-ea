"""The reference content of a new workspace: roles, regulations, currency, maturity."""

from __future__ import annotations

from sqlalchemy import select

from app.models.app_settings import AppSettings
from app.models.compliance_regulation import ComplianceRegulation
from app.models.maturity import MaturityDimension
from app.models.reference_model import ReferenceModel
from app.models.role import Role
from app.services import govorg_metamodel
from app.services.maturity import DEFAULT_MATURITY_DIMENSIONS
from app.services.program_content import DGA_MATURITY_MARKER, seed_program_content


async def _seed(db) -> dict:
    summary: dict = {}
    await seed_program_content(db, summary)
    await db.flush()
    return summary


async def test_the_governance_roles_are_created_once(db):
    summary = await _seed(db)
    assert set(summary["roles_created"]) == {
        "ea_working_team",
        "chief_architect",
        "ea_governance_committee",
    }
    roles = {r.key: r.permissions for r in (await db.execute(select(Role))).scalars()}
    assert roles["chief_architect"].get("governance.approve_step") is True
    assert roles["ea_governance_committee"].get("governance.approve_step") is True
    # The working team drafts but never approves.
    assert roles["ea_working_team"].get("governance.approve_step") is not True
    assert roles["ea_working_team"].get("inventory.approval_status") is not True

    assert "roles_created" not in await _seed(db)


async def test_the_saudi_regulations_are_created_once(db):
    keys = {"nca_ecc", "ndmo_dm", "pdpl", "dga_policy"}
    assert set((await _seed(db))["regulations_created"]) == keys
    stored = {r.key: r for r in (await db.execute(select(ComplianceRegulation))).scalars()}
    assert all(stored[key].is_enabled for key in keys)

    assert "regulations_created" not in await _seed(db)


async def test_the_dga_domains_replace_the_legacy_maturity_dimensions_once(db):
    legacy = MaturityDimension(
        key="governance", name="EA Governance & Organization", built_in=True, is_active=True
    )
    custom = MaturityDimension(key="cloud", name="Cloud", built_in=False, is_active=True)
    db.add_all([legacy, custom])
    await db.flush()

    summary = await _seed(db)
    rows = await db.execute(select(MaturityDimension).where(MaturityDimension.is_active))
    assert {d.key for d in rows.scalars()} == {k for k, _, _ in DEFAULT_MATURITY_DIMENSIONS} | {
        "cloud"
    }
    assert summary["maturity_dimensions_retired"] == ["governance"]
    settings = (await db.execute(select(AppSettings))).scalar_one()
    assert settings.general_settings[DGA_MATURITY_MARKER] is True

    # An administrator switches the old one on again; a later start leaves it on.
    legacy.is_active = True
    await db.flush()
    assert "maturity_dimensions_retired" not in await _seed(db)
    assert legacy.is_active is True


async def test_a_new_workspace_holds_no_sample_reference_model(db):
    await govorg_metamodel.ensure_installed(db)
    assert (await db.execute(select(ReferenceModel))).scalars().all() == []


async def _currency_after_install(db) -> str:
    await govorg_metamodel.ensure_installed(db)
    row = (await db.execute(select(AppSettings))).scalar_one()
    await db.refresh(row)
    return row.general_settings["currency"]


async def test_a_new_workspace_uses_the_saudi_riyal(db):
    assert await _currency_after_install(db) == "SAR"


async def test_a_chosen_currency_is_kept(db):
    db.add(AppSettings(id="default", email_settings={}, general_settings={"currency": "USD"}))
    await db.flush()
    assert await _currency_after_install(db) == "USD"
