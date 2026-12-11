"""Compare ORM models with the migrated isolated schema (POC tables only). Fresh process."""
import asyncio, os
assert os.environ["POSTGRES_PORT"] == "55432"
from sqlalchemy.ext.asyncio import create_async_engine
from alembic.migration import MigrationContext
from alembic.autogenerate import compare_metadata
import app.models  # noqa
from app.models.base import Base
from app.config import settings
async def m():
    eng = create_async_engine(settings.database_url)
    async with eng.connect() as c:
        diffs = await c.run_sync(lambda s: compare_metadata(MigrationContext.configure(s, opts={"compare_type": True}), Base.metadata))
    poc = [d for d in diffs if "data_model" in repr(d)]
    print(f"POC-table diffs between models and migration 1190: {len(poc)}")
    for d in poc: print("  ", repr(d)[:200])
asyncio.run(m())
