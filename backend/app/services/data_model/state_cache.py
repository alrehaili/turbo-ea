"""Per-process cache of each model's last committed semantic state.

A command used to reload the whole model before applying its operations
(~120 ms at Large, ~300 ms at Stress). The state a command produces is the
next command's starting point, so this process keeps it — but only once the
transaction that wrote it has committed, and only under a key that names the
exact committed state:

    (model id, model created_at, revision)

``revision`` is read under the model's row lock, so a hit is the state the
database holds. ``created_at`` separates a model from a later import that
reuses its id. Anything else — another process committed, a rollback, a
restart, eviction — is a miss, and the caller loads from the database.

Records in a ``ModelState`` are frozen and ``apply_ops`` copies the maps
before changing them, so a cached state is never mutated by its readers.
"""

from __future__ import annotations

import uuid
from collections import OrderedDict
from datetime import datetime

from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session

from app.services.data_model.semantic import ModelState

# A Stress model (1,000 entities, 31k attributes) holds a few tens of MB of
# small Python objects; keep only the models being edited right now.
MAX_MODELS = 4

_PENDING = "data_model_state_cache_pending"

Key = tuple[uuid.UUID, datetime | None, int]

_cache: OrderedDict[uuid.UUID, tuple[Key, ModelState]] = OrderedDict()


def get(model_id: uuid.UUID, created_at: datetime | None, revision: int) -> ModelState | None:
    hit = _cache.get(model_id)
    if hit is None or hit[0] != (model_id, created_at, revision):
        return None
    _cache.move_to_end(model_id)
    return hit[1]


def put_on_commit(
    db: AsyncSession,
    model_id: uuid.UUID,
    created_at: datetime | None,
    revision: int,
    state: ModelState,
) -> None:
    """Cache ``state`` as ``revision`` once ``db``'s transaction commits.

    The entry for this model is dropped now: until the commit lands, the
    database still holds the previous revision and no older entry may serve.
    """
    _cache.pop(model_id, None)
    db.sync_session.info.setdefault(_PENDING, {})[model_id] = (
        (model_id, created_at, revision),
        state,
    )


def invalidate(model_id: uuid.UUID) -> None:
    _cache.pop(model_id, None)


def clear() -> None:
    _cache.clear()


@event.listens_for(Session, "after_commit")
def _promote(session: Session) -> None:
    pending = session.info.pop(_PENDING, None)
    if not pending:
        return
    for model_id, entry in pending.items():
        _cache[model_id] = entry
        _cache.move_to_end(model_id)
    while len(_cache) > MAX_MODELS:
        _cache.popitem(last=False)


@event.listens_for(Session, "after_rollback")
def _discard(session: Session) -> None:
    pending = session.info.pop(_PENDING, None)
    if pending:
        for model_id in pending:
            _cache.pop(model_id, None)
