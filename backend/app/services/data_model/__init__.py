"""Data Model Designer — isolated POC semantic domain.

``semantic`` is pure (no database): model state, typed commands, the one
validator, canonical form, inverse (undo) and copy planning. ``store`` loads
and persists that state with the ORM; ``service`` adds locking, concurrency,
idempotency, publication, views and transfer.
"""
