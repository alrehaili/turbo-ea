"""The GovOrg workspace is installed in its own schema, whatever the search path can see.

In one process without xdist (mutmut's clean pass, a plain local run) the root
engine builds every table in ``public``. The install here used to reuse those
tables, because ``create_all`` skips a table the search path already shows, and
committed its roles into ``public.roles``; the next test outside this folder then
failed on a duplicate ``admin`` role.
"""

from __future__ import annotations

import uuid

from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

from app.models import Base
from tests.api.govorg.conftest import ROLES, _install
from tests.conftest import _test_db_url, one_schema_at_a_time


async def test_the_install_never_writes_into_a_schema_behind_it():
    tag = uuid.uuid4().hex[:8]
    shared, own = f"iso_shared_{tag}", f"iso_own_{tag}"
    raw = create_async_engine(_test_db_url(), poolclass=NullPool)
    # What the root engine leaves in public: every table, already created.
    async with raw.begin() as conn:
        await one_schema_at_a_time(conn)
        await conn.execute(text(f"CREATE SCHEMA {shared}"))
        await conn.execute(text(f"SET LOCAL search_path TO {shared}"))
        await conn.run_sync(Base.metadata.create_all)
    engine = create_async_engine(
        _test_db_url(),
        poolclass=NullPool,
        connect_args={"server_settings": {"search_path": f"{own},{shared}"}},
    )
    try:
        await _install(engine, own)
        async with raw.connect() as conn:
            behind = (await conn.execute(text(f"SELECT count(*) FROM {shared}.roles"))).scalar()
            mine = (await conn.execute(text(f"SELECT key FROM {own}.roles"))).scalars().all()
        assert behind == 0
        assert set(ROLES) <= set(mine)
    finally:
        await engine.dispose()
        async with raw.begin() as conn:
            await one_schema_at_a_time(conn)
            await conn.execute(text(f"DROP SCHEMA IF EXISTS {own} CASCADE"))
            await conn.execute(text(f"DROP SCHEMA IF EXISTS {shared} CASCADE"))
        await raw.dispose()
