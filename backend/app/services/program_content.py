"""Reference content a new workspace starts with: the governance roles, the Saudi
regulations, the EA programme and its practice checklist, the maturity domains
and the reference-model starters. None of it is a card or a card type."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.permissions import MEMBER_PERMISSIONS, VIEWER_PERMISSIONS
from app.models.app_settings import AppSettings
from app.models.role import Role

# Set once the DGA maturity domains have replaced the earlier dimensions.
DGA_MATURITY_MARKER = "dgaMaturityDomainsApplied"

DEFAULT_CURRENCY = "SAR"

#: What each assessment looks for; the compliance scanner puts the text into its prompt.
SAUDI_REGULATION_PACK: list[dict] = [
    {
        "key": "nca_ecc",
        "label": "NCA Essential Cybersecurity Controls (ECC)",
        "description": (
            "Assess alignment with the Saudi National Cybersecurity Authority's "
            "Essential Cybersecurity Controls. Flag applications and technology "
            "without a defined deployment model, internet-facing systems lacking "
            "hardening evidence in their descriptions, products past the end of "
            "vendor support, and landscape gaps such as missing cybersecurity "
            "ownership roles or absent incident-response capability. Also flag "
            "in-scope applications that no security hardware, security software "
            "or security service secures."
        ),
        "sort_order": 110,
    },
    {
        "key": "ndmo_dm",
        "label": "NDMO Data Management & Personal Data Protection Standards",
        "description": (
            "Assess alignment with the Saudi National Data Management Office "
            "standards. Flag Data Objects without an information classification, "
            "classified Data Objects that no Organizational Unit owns, sensitive "
            "data carried by an integration without a recorded authentication "
            "method, and missing data stewards."
        ),
        "sort_order": 120,
    },
    {
        "key": "pdpl",
        "label": "PDPL (Saudi Personal Data Protection Law)",
        "description": (
            "Assess PDPL compliance. Flag Data Objects that hold personal data "
            "and lack recorded storage rules or a data steward, applications "
            "processing personal data without a responsible owner, and "
            "cross-border or external-party exchanges of personal data without "
            "documented safeguards."
        ),
        "sort_order": 130,
    },
    {
        "key": "dga_policy",
        "label": "DGA Digital Government Policy Checks",
        "description": (
            "Assess alignment with Digital Government Authority expectations. "
            "Flag services without a digital delivery channel, services without "
            "an owner, applications that support no business capability, and "
            "capabilities that several applications cover in the same way."
        ),
        "sort_order": 140,
    },
]


def _governance_roles() -> list[dict]:
    working_team = {
        k: v for k, v in MEMBER_PERMISSIONS.items() if k not in ("inventory.approval_status",)
    }
    working_team.update(
        {
            "nora.view": True,
            "nora.manage": True,
            "maturity.view": True,
            "maturity.manage": True,
            "reference_models.view": True,
            "reference_models.manage": True,
        }
    )
    chief_architect = {
        **MEMBER_PERMISSIONS,
        "governance.approve_step": True,
        "nora.view": True,
        "nora.manage": True,
        "maturity.view": True,
        "maturity.manage": True,
        "reference_models.view": True,
        "reference_models.manage": True,
    }
    committee = {
        **VIEWER_PERMISSIONS,
        "inventory.approval_status": True,
        "governance.approve_step": True,
        "nora.view": True,
    }
    return [
        {
            "key": "ea_working_team",
            "label": "EA Working Team",
            "description": (
                "EA working team — drafts and maintains architecture "
                "content but cannot approve deliverables."
            ),
            "color": "#0288d1",
            "permissions": working_team,
            "sort_order": 10,
        },
        {
            "key": "chief_architect",
            "label": "Chief Architect",
            "description": (
                "Chief Architect — full authoring rights plus the first "
                "review step of the governance chain."
            ),
            "color": "#6a1b9a",
            "permissions": chief_architect,
            "sort_order": 11,
        },
        {
            "key": "ea_governance_committee",
            "label": "EA Governance Committee",
            "description": (
                "EA Governance Committee — read access across the "
                "landscape plus final approval of stage deliverables."
            ),
            "color": "#c62828",
            "permissions": committee,
            "sort_order": 12,
        },
    ]


async def get_or_create_settings_row(db: AsyncSession) -> AppSettings:
    result = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    row = result.scalar_one_or_none()
    if row is None:
        row = AppSettings(id="default", email_settings={})
        db.add(row)
        await db.flush()
    return row


async def seed_program_content(db: AsyncSession, summary: dict) -> None:
    """The reference content that does not depend on a card type: governance
    roles, regulations, the EA programme, maturity dimensions and reference
    models. Each part is idempotent; what it did goes into ``summary``.
    Flushes, never commits."""
    # ── governance role pack (WP2.3) ───────────────────────────────
    role_rows = await db.execute(select(Role.key))
    existing_role_keys = {r for (r,) in role_rows.all()}
    for role_def in _governance_roles():
        if role_def["key"] in existing_role_keys:
            continue
        db.add(Role(**role_def, is_system=False, is_default=False))
        summary.setdefault("roles_created", []).append(role_def["key"])

    # ── Saudi compliance regulation pack (WP4.4). Idempotent by
    # key; follows the built-in regulation precedent (label + scanner-scope
    # description, no translations — labels are proper names).
    from app.models.compliance_regulation import ComplianceRegulation

    reg_rows = await db.execute(select(ComplianceRegulation.key))
    existing_regs = {k for (k,) in reg_rows.all()}
    for reg in SAUDI_REGULATION_PACK:
        if reg["key"] in existing_regs:
            continue
        db.add(ComplianceRegulation(**reg, built_in=False, is_enabled=True))
        summary.setdefault("regulations_created", []).append(reg["key"])

    # ── seed the EA Program deliverable catalogue (WP3.1 + WP6.1) ──
    # Methodology resolution: an explicit stored version wins; otherwise an
    # install that already carries deliverable rows is a pre-WP6.1 v1
    # program (never silently rewritten), and a fresh install starts on the
    # updated 7-phase methodology (v2).
    from app.models.nora_program import EaProgramDeliverable
    from app.services.nora_program import (
        NORA_METHODOLOGY_VERSIONS,
        seed_nora_program,
    )

    settings_row = await get_or_create_settings_row(db)
    general_pre = dict(settings_row.general_settings or {})
    methodology = general_pre.get("noraMethodologyVersion")
    if methodology not in NORA_METHODOLOGY_VERSIONS:
        has_rows = (
            await db.execute(select(EaProgramDeliverable.id).limit(1))
        ).scalar_one_or_none() is not None
        methodology = "v1" if has_rows else "v2"
    summary["methodology"] = methodology
    summary["program_deliverables_created"] = await seed_nora_program(db, methodology=methodology)

    # WP6.8 — the pre-methodology practice-establishment checklist (the
    # Practice Guideline's ten operating-model artifacts), idempotent by key.
    from app.services.nora_program import seed_practice_checklist

    summary["practice_checklist_created"] = await seed_practice_checklist(db)

    # ── seed the EA maturity dimension catalogue (WP5.2) ───────────
    from app.services.maturity import retire_legacy_dimensions, seed_maturity_dimensions

    summary["maturity_dimensions_created"] = await seed_maturity_dimensions(db)
    # The DGA eight-domain model replaces the fork's original ten
    # dimensions. Once per install (marker), so a legacy dimension an admin
    # re-activates afterwards stays active.
    maturity_row = await get_or_create_settings_row(db)
    maturity_general = dict(maturity_row.general_settings or {})
    if not maturity_general.get(DGA_MATURITY_MARKER):
        summary["maturity_dimensions_retired"] = await retire_legacy_dimensions(db)
        maturity_general[DGA_MATURITY_MARKER] = True
        maturity_row.general_settings = maturity_general

    # ── seed the kit-preview reference-model starters (WP100.3) ────
    from app.services.reference_models import seed_reference_model_starters

    summary["reference_models_created"] = await seed_reference_model_starters(db)
