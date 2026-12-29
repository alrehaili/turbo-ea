"""One GovOrg workspace per test process, shared by every test in this folder.

Installing the metamodel takes seconds, so it is done once, in a schema of its
own, and committed. Each test then works inside the usual transaction that is
rolled back at the end (``db`` in ``tests/conftest.py``, which picks up the
``test_engine`` defined here).
"""

from __future__ import annotations

import asyncio
import importlib.util
import os
import sys
import uuid
from datetime import date
from pathlib import Path

import pytest
from sqlalchemy import inspect, select, text
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.pool import NullPool

from app.models import Base
from app.models.card import Card
from app.models.relation import Relation
from app.models.relation_type import RelationType
from app.models.role import Role
from app.models.stakeholder import Stakeholder
from app.models.stakeholder_role_definition import StakeholderRoleDefinition
from app.services import govorg_metamodel, semantics
from app.services.permission_service import PermissionService
from tests.conftest import (
    _test_db_url,
    auth_headers,
    create_card,
    create_user,
    one_schema_at_a_time,
)

READ = {
    "inventory.view": True,
    "reports.ea_dashboard": True,
    "assessments.view": True,
    "tech_standards.view": True,
}
#: What each person may do. The administrator holds the wildcard and nothing by name.
ROLES = {
    "admin": {"*": True},
    "practitioner": {**READ, "assessments.manage": True},
    "reviewer": {**READ, "assessments.review": True},
    "approver": {**READ, "governance.approve_step": True},
    "reader": READ,
    "outsider": {"inventory.view": True},
}
#: A second person with the same role, for the independence rules.
PEOPLE = {
    **{name: name for name in ROLES},
    "owner": "reader",
    "practitioner2": "practitioner",
    "delegate": "reader",
}


async def _install(engine, schema: str) -> None:
    raw = create_async_engine(_test_db_url(), poolclass=NullPool)
    async with raw.begin() as conn:
        await one_schema_at_a_time(conn)
        await conn.execute(text(f"DROP SCHEMA IF EXISTS {schema} CASCADE"))
        await conn.execute(text(f"CREATE SCHEMA {schema}"))
    await raw.dispose()
    async with engine.begin() as conn:
        await one_schema_at_a_time(conn)
        # Create the tables in this schema alone. create_all skips a table it can
        # already see through the search path, so with public in it, the root
        # engine's tables there (a run without xdist, mutmut's clean pass) were
        # reused and the roles below were committed into public.roles, where the
        # next test outside this folder failed on a duplicate "admin" role.
        await conn.execute(text(f"SET LOCAL search_path TO {schema}"))
        await conn.run_sync(Base.metadata.create_all)
    async with AsyncSession(engine, expire_on_commit=False) as session:
        for key, permissions in ROLES.items():
            session.add(Role(key=key, label=key.title(), permissions=permissions, color="#757575"))
        await govorg_metamodel.ensure_installed(session)
        await session.commit()


@pytest.fixture(scope="session")
def test_engine():
    """The engine of this folder: a schema with GovOrg already installed."""
    schema = f"govorg_{os.getenv('PYTEST_XDIST_WORKER') or os.getpid()}"
    engine = create_async_engine(
        _test_db_url(),
        poolclass=NullPool,
        connect_args={"server_settings": {"search_path": f"{schema},public"}},
    )

    async def drop():
        raw = create_async_engine(_test_db_url(), poolclass=NullPool)
        async with raw.begin() as conn:
            await one_schema_at_a_time(conn)
            await conn.execute(text(f"DROP SCHEMA IF EXISTS {schema} CASCADE"))
        await raw.dispose()
        await engine.dispose()

    try:
        asyncio.run(_install(engine, schema))
    except OSError as exc:
        pytest.fail(f"Test database not available ({exc})")
    yield engine
    asyncio.run(drop())


@pytest.fixture(autouse=True)
def govorg_profile():
    """What the application sets at start on a GovOrg database."""
    semantics.use_profile(semantics.GOVORG)
    yield
    semantics.use_profile(None)


class Workspace:
    """The people of a test, and calls made as one of them."""

    def __init__(self, client, db, people, relation_types):
        self.client, self.db, self.people = client, db, people
        self.headers = {name: auth_headers(user) for name, user in people.items()}
        #: ``REL-…`` → relation type key.
        self.rel = relation_types

    async def call(self, who: str, method: str, path: str, body=None, status: int | None = 200):
        # A refused write rolls the session back; what the test prepared must survive it.
        await self.db.commit()
        answer = await self.client.request(
            method, f"/api/v1{path}", json=body, headers=self.headers[who]
        )
        for held in list(self.db.sync_session.identity_map.values()):
            if inspect(held).expired:
                await self.db.refresh(held)
        if status is not None:
            assert answer.status_code == status, (who, method, path, answer.text[:600])
        return answer.json() if answer.content else None

    async def get(self, who: str, path: str, status: int = 200):
        return await self.call(who, "GET", path, status=status)

    async def refused(self, who: str, method: str, path: str, body, status: int, code: str):
        answer = await self.call(who, method, path, body, status)
        assert answer["detail"]["code"] == code, answer

    async def card(self, kind: str, name: str, attributes=None, **kwargs) -> Card:
        return await create_card(
            self.db, card_type=kind, name=name, attributes=attributes or {}, **kwargs
        )

    async def link(self, source: Card, ref: str | int, target: Card, attributes=None, **dates):
        number = f"REL-{int(ref):03d}" if str(ref).isdigit() else str(ref)
        row = Relation(
            type=self.rel[number],
            source_id=source.id,
            target_id=target.id,
            attributes=attributes or {},
            lifecycle=dates,
        )
        self.db.add(row)
        await self.db.flush()
        return row

    async def relation(self, ref: str, source: Card, target: Card) -> Relation:
        found = await self.db.execute(
            select(Relation).where(
                Relation.type == self.rel[ref],
                Relation.source_id == source.id,
                Relation.target_id == target.id,
            )
        )
        return found.scalar_one()

    async def changes(self, project: Card, card: Card) -> Relation:
        """The *Changes* relationship between a project and a card."""
        found = await self.db.execute(
            select(Relation).where(Relation.source_id == project.id, Relation.target_id == card.id)
        )
        return found.scalars().first()

    async def role(self, key: str, permissions: dict) -> None:
        row = await self.db.execute(select(Role).where(Role.key == key))
        row.scalar_one().permissions = permissions
        await self.db.flush()
        PermissionService.invalidate_role_cache(key)

    async def grants(self, card_type: str, role: str, permission: str) -> bool:
        row = await self.db.execute(
            select(StakeholderRoleDefinition.permissions).where(
                StakeholderRoleDefinition.card_type_key == card_type,
                StakeholderRoleDefinition.key == role,
            )
        )
        return bool((row.scalar_one() or {}).get(permission))

    async def stakeholder(self, card: Card, who: str, role: str = "responsible") -> Stakeholder:
        row = Stakeholder(card_id=card.id, user_id=self.people[who].id, role=role)
        self.db.add(row)
        await self.db.flush()
        return row


@pytest.fixture
async def ws(client, db) -> Workspace:
    people = {
        name: await create_user(
            db, email=f"{name}@example.com", role=role, display_name=name.title()
        )
        for name, role in PEOPLE.items()
    }
    rows = await db.execute(select(RelationType.source_ref, RelationType.key))
    return Workspace(client, db, people, {ref: key for ref, key in rows.all() if ref})


def _sample():
    path = Path(__file__).resolve().parents[4] / "scripts" / "govorg" / "sample_data.py"
    spec = importlib.util.spec_from_file_location("govorg_sample_data", path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


@pytest.fixture
async def sample(ws, db) -> dict[str, Card]:
    """The fictional organization of ``scripts/govorg/sample_data.py``, by its short ids."""
    data = _sample()
    cards: dict[str, Card] = {}
    gaps = {row[0] for row in data.GAPS}
    for row in [*data.CARDS, *data.GAPS]:
        key, kind, name, attributes = row[:4]
        cards[key] = Card(
            id=uuid.uuid4(),
            type=kind,
            name=name,
            attributes=dict(attributes),
            status="ACTIVE",
            approval_status="DRAFT" if key in gaps else "APPROVED",
            lifecycle={"active": row[5]} if len(row) > 5 else {},
            architecture_state="current",
        )
    # A parent before its children: the foreign key points at the same table.
    db.add_all(cards.values())
    await db.flush()
    for row in data.CARDS:
        if len(row) > 4 and row[4]:
            cards[row[0]].parent_id = cards[row[4]].id
    links = [
        (parts[0], int(parts[1]), target)
        for chunk in data.LINKS.replace("\n", ";").split(";")
        if (parts := chunk.split())
        for target in parts[2:]
    ]
    # Every block with a mandatory owner gets the one of its domain, as the script does.
    types = govorg_metamodel.shipped_release().types
    owners = {
        r["target_type_key"]: int(r["ref"][4:])
        for r in govorg_metamodel.shipped_release().relations.values()
        if r["source_type_key"] == "OrganizationalUnit" and r["label"] == "Owns"
    }
    owners["Application"] = 159
    links += [
        (data.OWNER_BY_CATEGORY[types[card.type]["category"]], owners[card.type], key)
        for key, card in cards.items()
        if card.type in owners and key not in gaps and card.type != "DataAttribute"
    ]
    links += [("ou_it", 160, k) for k in cards if cards[k].type == "Application" and k[0] == "a"]
    db.add_all(
        Relation(
            type=ws.rel[f"REL-{ref:03d}"],
            source_id=cards[source].id,
            target_id=cards[target].id,
            attributes={},
            lifecycle={},
        )
        for source, ref, target in links
    )
    await db.flush()
    return cards


@pytest.fixture
def today() -> date:
    from app.services.assessment_governance import now

    return now().date()
