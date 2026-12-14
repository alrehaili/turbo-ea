"""Who may open, edit and share one data model.

The ``data_models.*`` permissions say what a role may do with data models at
all; this module narrows that per model. A model is either:

* ``open`` — every holder of ``data_models.view`` sees it and every holder of
  ``data_models.edit`` edits it (how every model behaved before per-model
  access, and still the default);
* ``restricted`` — only its owner, the people it is shared with (at View or
  Edit) and administrators see it.

The owner and administrators also *manage* a model: change its access and who
it is shared with. Only an administrator changes its owner, so a model never
stays locked away when its owner leaves. An administrator is a role holding
the wildcard permission — the role the user is acting as, so an admin viewing
the app as another role sees what that role sees.

The role permission stays the ceiling: an Edit share does nothing for someone
whose role lacks ``data_models.edit`` (the route's own permission check says
no first). A model the caller may not see does not exist for them: 404, never
403, like a card outside their read scope.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterable, Mapping
from typing import Literal

from sqlalchemy import exists, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.elements import ColumnElement

from app.models.data_model import DataModel, DataModelShare
from app.models.user import User
from app.services.permission_service import PermissionService, effective_role_key

Level = Literal["view", "edit", "manage"]
_RANK: dict[str, int] = {"view": 1, "edit": 2, "manage": 3}

ACCESS_MODES = ("open", "restricted")
SHARE_LEVELS = ("view", "edit")


class AccessDeniedError(Exception):
    """``status`` 404 (the model is not visible) or 403 (visible, not enough)."""

    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


async def is_admin(db: AsyncSession, user: User) -> bool:
    role = await PermissionService.load_role(db, effective_role_key(user))
    return bool(role and role["permissions"].get("*"))


def level_for(
    model: DataModel, user_id: uuid.UUID, share_level: str | None, *, admin: bool
) -> Level | None:
    """The caller's level on ``model``: ``None`` when it is hidden from them."""
    if admin or (model.owner_id is not None and model.owner_id == user_id):
        return "manage"
    if model.access == "open":
        return "edit"
    if share_level in SHARE_LEVELS:
        return share_level  # type: ignore[return-value]
    return None


async def _share_level(db: AsyncSession, model_id: uuid.UUID, user_id: uuid.UUID) -> str | None:
    return (
        await db.execute(
            select(DataModelShare.level).where(
                DataModelShare.model_id == model_id, DataModelShare.user_id == user_id
            )
        )
    ).scalar_one_or_none()


async def caller_level(db: AsyncSession, user: User, model: DataModel) -> Level | None:
    admin = await is_admin(db, user)
    share = None
    if not admin and model.access == "restricted" and model.owner_id != user.id:
        share = await _share_level(db, model.id, user.id)
    return level_for(model, user.id, share, admin=admin)


async def require(db: AsyncSession, user: User, model: DataModel, need: Level) -> Level:
    """The caller's level, or ``AccessDeniedError``: 404 when the model is hidden
    from them, 403 when they see it but ``need`` is more than they hold."""
    level = await caller_level(db, user, model)
    if level is None:
        raise AccessDeniedError(404, "DM_MODEL_NOT_FOUND", "Data model not found")
    if _RANK[level] < _RANK[need]:
        raise AccessDeniedError(
            403,
            "DM_ACCESS_DENIED",
            "Only its owner or an administrator can manage this model"
            if need == "manage"
            else "This model is shared with you to view only",
        )
    return level


async def visible_filter(db: AsyncSession, user: User) -> ColumnElement[bool] | None:
    """A ``WHERE`` clause keeping the models the caller may see, or ``None``
    for an administrator, who sees them all."""
    if await is_admin(db, user):
        return None
    shared = exists().where(
        DataModelShare.model_id == DataModel.id, DataModelShare.user_id == user.id
    )
    return or_(DataModel.access == "open", DataModel.owner_id == user.id, shared)


async def levels_for(
    db: AsyncSession, user: User, models: list[DataModel]
) -> dict[uuid.UUID, Level | None]:
    """The caller's level on each model, in two queries however many there are."""
    admin = await is_admin(db, user)
    shares: dict[uuid.UUID, str] = {}
    if not admin and models:
        rows = await db.execute(
            select(DataModelShare.model_id, DataModelShare.level).where(
                DataModelShare.user_id == user.id,
                DataModelShare.model_id.in_([m.id for m in models]),
            )
        )
        shares = {mid: level for mid, level in rows.all()}
    return {m.id: level_for(m, user.id, shares.get(m.id), admin=admin) for m in models}


# ---------------------------------------------------------------------------
# Reading and changing who a model is shared with
# ---------------------------------------------------------------------------


async def _names(db: AsyncSession, ids: set[uuid.UUID]) -> dict[uuid.UUID, str]:
    if not ids:
        return {}
    rows = await db.execute(select(User.id, User.display_name).where(User.id.in_(ids)))
    return {uid: name for uid, name in rows.all()}


async def _shares(db: AsyncSession, model_id: uuid.UUID) -> list[DataModelShare]:
    return list(
        (
            await db.execute(
                select(DataModelShare)
                .where(DataModelShare.model_id == model_id)
                .order_by(DataModelShare.created_at, DataModelShare.id)
            )
        )
        .scalars()
        .all()
    )


def _ids(values: Iterable[uuid.UUID | None]) -> set[uuid.UUID]:
    return {v for v in values if v is not None}


async def access_payload(db: AsyncSession, user: User, model: DataModel) -> dict:
    """What the Share dialog shows: people by ``{id, display_name}`` only."""
    shares = await _shares(db, model.id)
    names = await _names(db, _ids(s.user_id for s in shares) | _ids([model.owner_id]))
    admin = await is_admin(db, user)
    return {
        "access": model.access,
        "owner": (
            {"id": str(model.owner_id), "display_name": names.get(model.owner_id, "")}
            if model.owner_id
            else None
        ),
        "shares": [
            {"user_id": str(s.user_id), "display_name": names.get(s.user_id, ""), "level": s.level}
            for s in shares
        ],
        "can_change_owner": admin,
    }


def share_items(
    old: dict[uuid.UUID, str], new: dict[uuid.UUID, str], names: dict[uuid.UUID, str]
) -> list[dict]:
    """``data_share.added`` / ``.removed`` / ``.changed`` per person, by name."""
    from app.services.audit_changes import item

    def name(uid: uuid.UUID) -> str:
        return names.get(uid) or str(uid)

    out = [
        item("data_share.added", user=name(u), level=lv) for u, lv in new.items() if u not in old
    ]
    out += [item("data_share.removed", user=name(u)) for u in old if u not in new]
    out += [
        item("data_share.changed", user=name(u), old=old[u], new=lv)
        for u, lv in new.items()
        if u in old and old[u] != lv
    ]
    return out


async def update_access(
    db: AsyncSession,
    user: User,
    model: DataModel,
    *,
    access: str,
    shares: Mapping[uuid.UUID, str],
    owner_id: uuid.UUID | None,
    change_owner: bool,
) -> tuple[dict, list[dict]]:
    """Replace a model's access, shares and (admins only) owner. Returns the
    audit ``changes`` and ``items``. Never commits.

    Raises ``AccessDeniedError`` 403 when a non-administrator changes the owner and
    422 when a named person is not an active user. The owner is never listed
    as a share: they hold the model already.
    """
    if change_owner and owner_id != model.owner_id and not await is_admin(db, user):
        raise AccessDeniedError(
            403, "DM_OWNER_ADMIN_ONLY", "Only an administrator can change the owner"
        )
    new_owner = owner_id if change_owner else model.owner_id
    wanted = {uid: lv for uid, lv in shares.items() if uid != new_owner}
    people = set(wanted) | ({new_owner} if new_owner else set())
    active = set(
        (
            await db.execute(select(User.id).where(User.id.in_(people), User.is_active.is_(True)))
        ).scalars()
    )
    if people - active:
        raise AccessDeniedError(
            422, "DM_SHARE_USER_UNKNOWN", "A person named is not an active user"
        )

    existing = {s.user_id: s for s in await _shares(db, model.id)}
    old = {uid: s.level for uid, s in existing.items()}
    names = await _names(db, set(old) | set(wanted) | _ids([model.owner_id, new_owner]))

    changes: dict[str, dict] = {}
    if access != model.access:
        changes["access"] = {"old": model.access, "new": access}
        model.access = access
    if new_owner != model.owner_id:
        changes["owner"] = {
            "old": names.get(model.owner_id) if model.owner_id else None,
            "new": names.get(new_owner) if new_owner else None,
        }
        model.owner_id = new_owner

    for uid, share in existing.items():
        if uid not in wanted:
            await db.delete(share)
        elif share.level != wanted[uid]:
            share.level = wanted[uid]
    for uid, lv in wanted.items():
        if uid not in existing:
            db.add(DataModelShare(model_id=model.id, user_id=uid, level=lv))
    await db.flush()
    return changes, share_items(old, wanted, names)
