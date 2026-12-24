"""Give the shipped metamodel its GovOrg keys on a database installed before the rename.

The release record says which profile key the database was installed with. When it is
not ``govorg``, the rows of that profile, the keys of its relationship types and every
stored reference to them (relations, saved reports, settings, card layouts) move to the
new key. A database installed after the rename, or on the standard metamodel, has
nothing to change. No card, relationship or value is added or deleted, and the text of
earlier decisions and signatures is left as it was written.

Revision ID: 1206
Revises: 1205
"""

from typing import Sequence, Union

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSON, JSONB

from alembic import op

revision: str = "1206"
down_revision: Union[str, None] = "1205"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

NEW = "govorg"


def _old_profile(bind: sa.Connection) -> str | None:
    releases = sa.table("metamodel_releases", sa.column("profile", sa.String))
    names = set(bind.scalars(sa.select(releases.c.profile).distinct())) - {NEW}
    if len(names) > 1:
        raise RuntimeError(f"More than one metamodel is recorded as installed: {len(names)}")
    return names.pop() if names else None


def upgrade() -> None:
    bind = op.get_bind()
    old = _old_profile(bind)
    if old is None:
        return
    # Longest context first: a bare occurrence of the old key in free text stays.
    pairs = (
        (f"{old}Rel", f"{NEW}Rel"),
        (f"/reports/{old}", f"/reports/{NEW}"),
        (f"export_{old}_", f"export_{NEW}_"),
        (f'"{old}"', f'"{NEW}"'),
    )
    inspector = sa.inspect(bind)
    for name in inspector.get_table_names():
        columns = [
            sa.column(c["name"], c["type"])
            for c in inspector.get_columns(name)
            if isinstance(c["type"], (sa.String, JSON, JSONB)) and not c.get("computed")
        ]
        table = sa.table(name, *columns)
        for column in columns:
            text = column if isinstance(column.type, sa.String) else sa.cast(column, sa.Text)
            value = text
            for before, after in pairs:
                value = sa.func.replace(value, before, after)
            if not isinstance(column.type, sa.String):
                value = sa.cast(value, column.type)
            bind.execute(
                sa.update(table)
                .where(sa.or_(*(text.contains(before, autoescape=True) for before, _ in pairs)))
                .values({column.name: value})
            )
    for name, field in (
        ("card_types", "source_profile"),
        ("relation_types", "source_profile"),
        ("metamodel_releases", "profile"),
    ):
        table = sa.table(name, sa.column(field, sa.String))
        bind.execute(sa.update(table).where(table.c[field] == old).values({field: NEW}))


def downgrade() -> None:
    # The former key is not recorded once it is replaced; the schema did not change.
    pass
