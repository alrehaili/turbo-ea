"""Isolated POC: prove migration 1190 upgrades, downgrades and matches the models.
Runs only against the isolated cluster (port 55432)."""
import asyncio, os, sys
assert os.environ["POSTGRES_PORT"] == "55432", "refusing: not the isolated POC cluster"
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine
from alembic.config import Config
from alembic import command
from alembic.migration import MigrationContext
from alembic.autogenerate import compare_metadata
import app.models  # noqa
from app.models.base import Base
from app.config import settings

url = settings.DATABASE_URL if hasattr(settings, "DATABASE_URL") else None
url = settings.database_url if url is None else url
eng = create_async_engine(url)
POC = [t for t in Base.metadata.sorted_tables if t.name.startswith("data_model")]
BASE = [t for t in Base.metadata.sorted_tables if t not in POC]
cfg = Config("alembic.ini")

async def main():
    async with eng.begin() as c:
        await c.execute(text("DROP SCHEMA public CASCADE")); await c.execute(text("CREATE SCHEMA public"))
        await c.run_sync(lambda s: Base.metadata.create_all(s, tables=BASE))
        await c.execute(text("CREATE TABLE alembic_version (version_num varchar(32) PRIMARY KEY)"))
        await c.execute(text("INSERT INTO alembic_version VALUES ('1189')"))
    def run(sync_conn, target, down=False):
        cfg.attributes["connection"] = sync_conn
        (command.downgrade if down else command.upgrade)(cfg, target)
    for target, down in (("head", False), ("1189", True), ("head", False)):
        async with eng.begin() as c:
            await c.run_sync(run, target, down)
        async with eng.connect() as c:
            n = (await c.execute(text("select count(*) from information_schema.tables where table_name like 'data_model%'"))).scalar()
            v = (await c.execute(text("select version_num from alembic_version"))).scalar()
        print(f"after {'downgrade' if down else 'upgrade'} {target}: version={v} poc_tables={n}")
    async with eng.connect() as c:
        diffs = await c.run_sync(lambda s: compare_metadata(MigrationContext.configure(s, opts={"compare_type": True}), Base.metadata))
    poc_diffs = [d for d in diffs if "data_model" in repr(d)]
    print("model-vs-migration diffs for POC tables:", len(poc_diffs))
    for d in poc_diffs: print("  ", d)
asyncio.run(main())
