"""Give accounts a session cut-off and set-password links an expiry.

``users.sessions_valid_after``: every session token issued before this moment
is refused. Set when the password or the sign-in method changes and when the
account is deactivated.

``users.password_setup_token_expires_at``: when the pending set-password link
stops working.

The cut-off is NULL for every existing row, so nobody is signed out by the
upgrade. A set-password link still open at the upgrade gets the lifetime of a
new one, counted from now; a link without a stamp is refused. Neither is a workspace-transfer column: both
describe one instance's sign-ins (``USER_COLUMNS`` is an explicit list).

[FORK] ``sessions_valid_after`` is already there: migration 1181 added it, as
the same nullable timestamp with time zone. This one adds, and on a downgrade
drops, the link's expiry only.

Revision ID: 191
Revises: 1213
"""

from datetime import datetime, timedelta, timezone
from typing import Union

import sqlalchemy as sa

from alembic import op

revision: str = "191"
down_revision: Union[str, None] = "1213"
branch_labels: Union[str, None] = None
depends_on: Union[str, None] = None

#: ``SETUP_LINK_TTL`` of ``app/models/user.py`` when this was written. Repeated
#: here: what a migration does must not change with the code.
OPEN_LINK_TTL = timedelta(days=7)


def _stamp_open_links(now: datetime) -> sa.Update:
    users = sa.table(
        "users",
        sa.column("password_setup_token", sa.String),
        sa.column("password_setup_token_expires_at", sa.DateTime(timezone=True)),
    )
    return (
        users.update()
        .where(users.c.password_setup_token.is_not(None))
        .values(password_setup_token_expires_at=now + OPEN_LINK_TTL)
    )


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("password_setup_token_expires_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.execute(_stamp_open_links(datetime.now(timezone.utc)))


def downgrade() -> None:
    op.drop_column("users", "password_setup_token_expires_at")
