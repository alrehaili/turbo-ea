"""Conceptual-model role registry (D-1, D-3; plan §11.2).

Which card types are *concepts*, *domains* and *context* in a Level 1 model,
and which relation types discovery may return, are data: an explicit list per
role, never inferred from a type's category. The registry lives in
``app_settings.general_settings["dataModelRoles"]`` (a small settings value —
it travels with a workspace bundle like any other preference) and is read and
written by key in SQL, never by rewriting the whole blob.

Every read filters the stored (or default) lists against the live metamodel:
a type that is missing or hidden — the NORA profile hides ``DataDomain``,
``BusinessContext`` and ``Organization`` — is dropped, and a relation type is
eligible only while it is visible and connects two role-bearing types. Nothing
here bypasses hidden-type filtering, and nothing modifies the metamodel.
"""

from __future__ import annotations

from typing import Any

from sqlalchemy import cast, func, literal, select, update
from sqlalchemy.dialects.postgresql import JSONB, insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.app_settings import AppSettings
from app.models.card_type import CardType
from app.models.relation_type import RelationType

SETTINGS_KEY = "dataModelRoles"
ROLE_LISTS = ("concept_types", "domain_types", "context_types")
ROLE_OF_LIST = {"concept_types": "concept", "domain_types": "domain", "context_types": "context"}
MAX_ENTRIES = 200

DEFAULT_ROLES: dict[str, list[str]] = {
    "concept_types": ["DataObject"],
    "domain_types": ["DataDomain"],
    "context_types": [
        "BusinessCapability",
        "BusinessProcess",
        "BusinessContext",
        "GovService",
        "Organization",
        "OrganizationalUnit",
        "Application",
    ],
    # Plan §3.2 "Use in L1" rows and the context-to-context list under it,
    # plus relGovServiceToDO (Gate A amendment GA-2). The nine further types
    # of plan §11.6 are not here until the user approves them.
    "eligible_relation_types": [
        "relDataObjToDataDomain",
        "relDataObjectToCapability",
        "relProcessToDataObj",
        "relAppToDataObj",
        "relNora2DataObjectApplication",
        "relNora2DataObjectOrganizationalUnit",
        "relGovServiceToDO",
        "relProcessToBC",
        "relProcessToOrg",
        "relProcessToApp",
        "relAppToBC",
        "relOrgToApp",
        "relBizCtxToBC",
        "relProcessToBizCtx",
        "relGovServiceToProcess",
        # The same meanings under the keys the GovOrg definition gave them.
        "govorgRel138",  # Data Domain contains Data Object
        "govorgRel064",  # Business Capability uses Data Object
        "govorgRel126",  # Business Process produces Data Object
        "govorgRel127",  # Service produces Data Object
        "govorgRel119",  # Application uses Data Object
        "govorgRel128",  # Application produces Data Object
        "govorgRel133",  # Data Object has authoritative source Application
        "govorgRel049",  # Organizational Unit owns Data Object
        "govorgRel110",  # Organizational Unit produces Data Object
        "govorgRel111",  # Organizational Unit consumes Data Object
        "govorgRel112",  # Organizational Unit maintains Data Object
        "govorgRel113",  # Organizational Unit custodian of Data Object
        "govorgRel060",  # Business Capability realized through Business Process
        "govorgRel045",  # Organizational Unit owns Business Process
        "govorgRel729",  # Application supports Business Process
        "govorgRel161",  # Organizational Unit uses Application
        "govorgRel065",  # Service provided through Business Process
    ],
}


class RoleRegistryError(ValueError):
    def __init__(self, errors: list[dict[str, Any]]):
        super().__init__("; ".join(e["message"] for e in errors))
        self.errors = errors


async def _stored(db: AsyncSession) -> dict | None:
    value = (
        await db.execute(
            select(AppSettings.general_settings[SETTINGS_KEY]).where(AppSettings.id == "default")
        )
    ).scalar_one_or_none()
    return value if isinstance(value, dict) else None


async def _metamodel(db: AsyncSession) -> tuple[set[str], dict[str, tuple[str, str]]]:
    """Visible card type keys, and visible relation types as key → (source, target)."""
    types = {
        k for (k,) in await db.execute(select(CardType.key).where(CardType.is_hidden.is_not(True)))
    }
    rels = {
        r.key: (r.source_type_key, r.target_type_key)
        for r in await db.execute(
            select(
                RelationType.key, RelationType.source_type_key, RelationType.target_type_key
            ).where(RelationType.is_hidden.is_not(True))
        )
    }
    return types, rels


def _strings(value: Any) -> list[str]:
    if not isinstance(value, list):
        return []
    return list(dict.fromkeys(v for v in value if isinstance(v, str) and v))


def effective(
    raw: dict | None, types: set[str], rels: dict[str, tuple[str, str]]
) -> dict[str, Any]:
    """The registry as it applies today: stored or default, filtered to the live metamodel.

    A type listed under two roles keeps the first (concept, then domain, then
    context), so the one-role-per-type rule holds even for a hand-edited value.
    """
    source = raw if raw is not None else DEFAULT_ROLES
    taken: set[str] = set()
    out: dict[str, Any] = {}
    for name in ROLE_LISTS:
        keep = [t for t in _strings(source.get(name)) if t in types and t not in taken]
        taken.update(keep)
        out[name] = keep
    out["eligible_relation_types"] = [
        k
        for k in _strings(source.get("eligible_relation_types"))
        if k in rels and rels[k][0] in taken and rels[k][1] in taken
    ]
    out["configured"] = raw is not None
    return out


async def get_roles(db: AsyncSession) -> dict[str, Any]:
    types, rels = await _metamodel(db)
    return effective(await _stored(db), types, rels)


def role_of(roles: dict[str, Any], type_key: str | None) -> str | None:
    for name, role in ROLE_OF_LIST.items():
        if type_key in roles.get(name, []):
            return role
    return None


def validate(
    payload: dict[str, Any], types: set[str], rels: dict[str, tuple[str, str]]
) -> list[dict[str, Any]]:
    """Every key exists and is visible; a type holds one role; a relation joins two roles."""
    errors: list[dict[str, Any]] = []
    owner: dict[str, str] = {}
    for name in ROLE_LISTS:
        for key in payload.get(name, []):
            if key not in types:
                errors.append(
                    {"field": name, "key": key, "message": f"{key} is not a visible card type"}
                )
            elif key in owner:
                errors.append(
                    {
                        "field": name,
                        "key": key,
                        "message": f"{key} already has the {ROLE_OF_LIST[owner[key]]} role",
                    }
                )
            else:
                owner[key] = name
    for key in payload.get("eligible_relation_types", []):
        if key not in rels:
            errors.append(
                {
                    "field": "eligible_relation_types",
                    "key": key,
                    "message": f"{key} is not a visible relation type",
                }
            )
        elif rels[key][0] not in owner or rels[key][1] not in owner:
            errors.append(
                {
                    "field": "eligible_relation_types",
                    "key": key,
                    "message": f"{key} does not connect two types that have a role",
                }
            )
    return errors


async def save_roles(db: AsyncSession, payload: dict[str, Any]) -> tuple[dict, dict]:
    """Validate and store; returns (previous effective, new effective). Caller commits."""
    clean = {
        name: _strings(payload.get(name))[:MAX_ENTRIES]
        for name in (*ROLE_LISTS, "eligible_relation_types")
    }
    types, rels = await _metamodel(db)
    errors = validate(clean, types, rels)
    if errors:
        raise RoleRegistryError(errors)
    before = effective(await _stored(db), types, rels)
    await db.execute(
        insert(AppSettings)
        .values(id="default", general_settings={}, email_settings={})
        .on_conflict_do_nothing(index_elements=["id"])
    )
    await db.execute(
        update(AppSettings)
        .where(AppSettings.id == "default")
        .values(
            general_settings=func.coalesce(
                AppSettings.general_settings, cast(literal({}, JSONB), JSONB)
            ).op("||")(literal({SETTINGS_KEY: clean}, JSONB))
        )
    )
    return before, effective(clean, types, rels)


async def reset_roles(db: AsyncSession) -> None:
    """Back to the defaults: removes the key (the caller commits)."""
    await db.execute(
        update(AppSettings)
        .where(AppSettings.id == "default")
        .values(general_settings=AppSettings.general_settings.op("-")(SETTINGS_KEY))
    )
