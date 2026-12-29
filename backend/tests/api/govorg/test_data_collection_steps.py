"""Data collection after the draft: sending, returning, importing together,
reminders, progress and copying a round (GD-51)."""

from __future__ import annotations

import uuid
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta, timezone

import pytest
from sqlalchemy import func, select

from app.models.card import Card
from app.models.data_collection import CollectionAssignment, CollectionFile, CollectionRound
from app.models.relation import Relation
from app.models.relation_type import RelationType
from app.models.todo import Todo
from app.services import data_collection
from app.services.card_read_scope import CardReadScope
from app.services.govorg_reports import readiness
from tests.api.govorg.conftest import READ
from tests.api.govorg.test_data_collection import (  # noqa: F401  (fixtures)
    BASE,
    MANAGE,
    _ask,
    _card_names,
    _file,
    _hide,
    _keys,
    _round,
    coordinator,
    departments,
)


@pytest.fixture(autouse=True)
def delivered(monkeypatch):
    """The messages a route schedules after its commit."""
    calls: list[dict] = []

    async def deliver(recipients, *, notif_type, actor_id=None):
        calls.extend({**r, "type": notif_type} for r in recipients)

    for module in ("api.v1.data_collection", "services.data_collection"):
        monkeypatch.setattr(f"app.{module}.deliver_notification_batch", deliver)
    return calls


async def _step(ws, assignment, name, status=200, body=None, who="practitioner"):
    path = f"{BASE}/assignments/{assignment['id']}/{name}"
    return await ws.call(who, "POST", path, body, status)


async def _return(ws, assignment, data, status=200, who="practitioner", name="filled.xlsx"):
    await ws.db.commit()
    answer = await ws.client.post(
        f"/api/v1{BASE}/assignments/{assignment['id']}/return",
        files={"file": (name, data)},
        headers=ws.headers[who],
    )
    assert answer.status_code == status, answer.text[:400]
    ws.db.expire_all()
    for person in ws.people.values():
        await ws.db.refresh(person)
    return answer.json()


async def _sent(ws, round_id, unit, types, **values):
    """A sent assignment and its file."""
    values = values or {"contact_name": "A colleague"}
    asked = await _ask(ws, round_id, unit, types, **values)
    await _step(ws, asked, "send")
    return asked, await _file(ws, asked)


async def _joint(ws, round_id, assignments, action="preview", status=200, **values):
    body = {"assignment_ids": [a["id"] for a in assignments], **values}
    path = f"{BASE}/rounds/{round_id}/{action}"
    result = await ws.call("practitioner", "POST", path, body, status)
    ws.db.expire_all()
    for person in ws.people.values():
        await ws.db.refresh(person)
    return result


def _codes(result, level="error") -> list[str]:
    return [i["code"] for i in result["issues"] if i["level"] == level]


def _decide(issue, action) -> dict:
    return {
        "assignment_id": issue["file"],
        "sheet": issue["sheet"],
        "row": issue["row"],
        "action": action,
    }


async def _todos(ws) -> list[Todo]:
    rows = await ws.db.execute(select(Todo).where(Todo.link.like("/data-collection/%")))
    return list(rows.scalars())


class TestSteps:
    async def test_from_draft_to_closed(self, departments, coordinator, delivered):  # noqa: F811
        ws = coordinator
        contact = ws.people["reader"]
        made = await _round(ws)
        asked = await _ask(
            ws,
            made["id"],
            departments["finance"],
            ["Application"],
            contact_user_id=str(contact.id),
        )
        assert await ws.get("reader", f"{BASE}/mine") == []
        sent = await _step(ws, asked, "send")
        assert sent["status"] == "sent"
        (todo,) = await _todos(ws)
        assert (todo.assigned_to, todo.status, todo.is_system) == (contact.id, "open", True)
        assert todo.due_date.isoformat() == made["due_date"]
        assert [(m["user_id"], m["type"]) for m in delivered] == [(contact.id, "todo_assigned")]

        (mine,) = await ws.get("reader", f"{BASE}/mine")
        assert (mine["unit"]["name"], mine["status"], mine["file_name"]) == (
            "Finance",
            "sent",
            None,
        )
        book = await _file(ws, asked, who="reader")
        await _return(ws, asked, book.bytes(), who="reader")
        (mine,) = await ws.get("reader", f"{BASE}/mine")
        assert (mine["status"], mine["file_name"]) == ("returned", "filled.xlsx")
        assert (await _todos(ws))[0].status == "done"

        back = await _step(ws, asked, "send-back", body={"comment": " Add the owners "})
        assert (back["status"], back["comment"]) == ("sent", "Add the owners")
        assert (await _todos(ws))[0].status == "open"
        assert "Add the owners" in delivered[-1]["message"]
        await _return(ws, asked, book.bytes(), who="reader")
        assert (await ws.get("reader", f"{BASE}/mine"))[0]["comment"] is None

        preview = await _joint(ws, made["id"], [asked])
        done = await _joint(ws, made["id"], [asked], "import", digest=preview["digest"])
        # A department that confirms its data as it is has answered too.
        assert (done["applied"], done["created"], done["updated"]) == (True, 0, 0)
        closed = await _step(ws, asked, "close")
        assert (closed["status"], closed["created"], closed["updated"]) == ("closed", 0, 0)

    async def test_a_step_out_of_order_is_refused(self, departments, coordinator):  # noqa: F811
        ws = coordinator
        made = await _round(ws)
        asked = await _ask(ws, made["id"], departments["finance"], ["Application"])
        missing = await _step(ws, asked, "send", 409)
        assert missing["detail"]["code"] == "contact_missing"
        for name, body in (("send-back", {"comment": "X"}), ("cancel", None), ("close", None)):
            answer = await _step(ws, asked, name, 409, body)
            assert answer["detail"]["code"] == "wrong_status", name
        path = f"{BASE}/assignments/{asked['id']}"
        await ws.call("practitioner", "PATCH", path, {"contact_name": "A colleague"})
        await _step(ws, asked, "send")
        await _step(ws, asked, "send", 409)
        await _step(ws, asked, "send-back", 422, {"comment": "  "})

    async def test_cancelling_removes_the_to_do(self, departments, coordinator):  # noqa: F811
        ws = coordinator
        made = await _round(ws)
        reader = str(ws.people["reader"].id)
        asked, book = await _sent(
            ws, made["id"], departments["finance"], ["Application"], contact_user_id=reader
        )
        assert len(await _todos(ws)) == 1
        assert (await _step(ws, asked, "cancel"))["status"] == "cancelled"
        assert await _todos(ws) == []
        assert await ws.get("reader", f"{BASE}/mine") == []
        await _return(ws, asked, book.bytes(), 404, who="reader")
        await _return(ws, asked, book.bytes(), 409)

    async def test_the_to_do_follows_the_round(self, departments, coordinator):  # noqa: F811
        ws = coordinator
        made = await _round(ws)
        reader = str(ws.people["reader"].id)
        await _sent(ws, made["id"], departments["finance"], ["Application"], contact_user_id=reader)
        body = {"due_date": "2027-06-30", "name": "Moved"}
        await ws.call("practitioner", "PATCH", f"{BASE}/rounds/{made['id']}", body, 204)
        (todo,) = await _todos(ws)
        assert todo.due_date == date(2027, 6, 30)
        assert "Moved" in todo.description

    @pytest.mark.parametrize("lost", ["export", "unit", "type"])
    async def test_a_contact_must_be_able_to_answer(
        self,
        departments,  # noqa: F811
        coordinator,  # noqa: F811
        lost,
    ):
        ws = coordinator
        if lost == "export":
            await ws.role("reader", READ)
        else:
            await _hide_from_reader(ws, "OrganizationalUnit" if lost == "unit" else "Application")
        made = await _round(ws)
        answer = await _ask(
            ws,
            made["id"],
            departments["finance"],
            ["Application"],
            422,
            contact_user_id=str(ws.people["reader"].id),
        )
        assert answer["detail"]["code"] == "contact_without_access"


async def _hide_from_reader(ws, type_key):
    from app.models.card_type import CardType
    from app.services.permission_service import PermissionService

    row = await ws.db.execute(select(CardType).where(CardType.key == type_key))
    row.scalar_one().role_permissions = {"reader": {"inventory.view": False}}
    await ws.db.flush()
    PermissionService.invalidate_type_permission_cache()


class TestReturnedFile:
    async def test_only_its_own_file_is_taken(self, departments, coordinator):  # noqa: F811
        ws = coordinator
        made = await _round(ws)
        finance, book = await _sent(ws, made["id"], departments["finance"], ["Application"])
        health, _ = await _sent(ws, made["id"], departments["health"], ["Application"])
        answer = await _return(ws, health, book.bytes(), 422)
        assert answer["detail"]["code"] == "other_assignment"
        book.sheet("guide").cell(1, 2).value = None
        answer = await _return(ws, finance, book.bytes(), 422)
        assert answer["detail"]["code"] == "other_assignment"
        await _return(ws, finance, b"not a workbook", 400)
        await _return(ws, finance, b"text", 400, name="a.exe")
        assert await ws.db.scalar(select(func.count()).select_from(CollectionFile)) == 0

    async def test_a_later_file_replaces_the_first(self, departments, coordinator):  # noqa: F811
        ws = coordinator
        made = await _round(ws)
        asked, book = await _sent(ws, made["id"], departments["finance"], ["Application"])
        await _return(ws, asked, book.bytes(), name="one.xlsx")
        await _return(ws, asked, book.bytes(), name="two.xlsx")
        rows = await ws.db.execute(select(CollectionFile.name))
        assert rows.scalars().all() == ["two.xlsx"]

    async def test_who_may_download_it(self, departments, coordinator):  # noqa: F811
        ws = coordinator
        made = await _round(ws)
        reader = str(ws.people["reader"].id)
        asked, book = await _sent(
            ws, made["id"], departments["finance"], ["Application"], contact_user_id=reader
        )
        path = f"/api/v1{BASE}/assignments/{asked['id']}/returned"

        async def status(who):
            await ws.db.commit()
            return (await ws.client.get(path, headers=ws.headers[who])).status_code

        assert await status("practitioner") == 404
        await _return(ws, asked, book.bytes(), who="reader")
        assert await status("practitioner") == 200
        assert await status("reader") == 200
        assert await status("owner") == 404  # the same role, but not the contact
        # It was built with somebody else's rights.
        await ws.role("practitioner", {**MANAGE, "costs.view": False})
        assert await status("practitioner") == 403

    async def test_the_contact_gets_the_costs_they_may_see(
        self,
        departments,  # noqa: F811
        coordinator,  # noqa: F811
    ):
        ws = coordinator
        project = await ws.card("Project", "Move", {"budget": 7654321})
        await ws.link(departments["finance"], 6, project)
        made = await _round(ws)
        reader = str(ws.people["reader"].id)
        asked, _ = await _sent(
            ws, made["id"], departments["finance"], ["Project"], contact_user_id=reader
        )
        assert "attributes.budget" not in _keys(await _file(ws, asked, who="reader"))
        await ws.role("reader", {**READ, "inventory.export": True, "costs.view": True})
        assert "attributes.budget" in _keys(await _file(ws, asked, who="reader"))


class TestJointImport:
    @pytest.fixture
    async def both(self, departments, coordinator):  # noqa: F811
        """Finance and Health, asked for their applications."""
        ws = coordinator
        made = await _round(ws)
        finance = await _sent(ws, made["id"], departments["finance"], ["Application"])
        health = await _sent(ws, made["id"], departments["health"], ["Application"])
        return made["id"], finance, health

    async def _hand_in(self, ws, *pairs):
        for asked, book in pairs:
            await _return(ws, asked, book.bytes())

    async def test_files_may_name_each_others_new_cards(self, both, coordinator):  # noqa: F811
        ws = coordinator
        round_id, finance, health = both
        rows = await ws.db.execute(
            select(RelationType.key).where(
                RelationType.source_type_key == "OrganizationalUnit",
                RelationType.target_type_key == "Application",
                RelationType.source_ref == "REL-159",
            )
        )
        owns = rows.scalar_one()
        finance[1].add(finance[1].sheet("card:Application"), name="Billing")
        # Health states that Finance owns what only the file of Finance adds.
        links = health[1].sheet("relationships")
        health[1].add(links, type=owns, source="Finance", target="Billing")
        await self._hand_in(ws, finance, health)

        alone = await _joint(ws, round_id, [health[0]])
        assert _codes(alone) == ["reference_missing"]
        preview = await _joint(ws, round_id, [finance[0], health[0]])
        assert preview["errors"] == 0, preview["issues"]
        assert {c["file"] for c in preview["changes"]} == {finance[0]["id"], health[0]["id"]}
        done = await _joint(
            ws, round_id, [finance[0], health[0]], "import", digest=preview["digest"]
        )
        assert (done["applied"], done["created"]) == (True, 2)
        read = await ws.get("practitioner", f"{BASE}/rounds/{round_id}")
        assert {(a["unit"]["name"], a["status"], a["created"]) for a in read["assignments"]} == {
            ("Finance", "imported", 1),
            ("Health", "imported", 1),
        }
        new = (await ws.db.execute(select(Card).where(Card.name == "Billing"))).scalar_one()
        assert await ws.db.scalar(
            select(func.count()).select_from(Relation).where(Relation.target_id == new.id)
        )

    async def test_the_same_new_card_in_two_files(self, both, coordinator):  # noqa: F811
        ws = coordinator
        round_id, finance, health = both
        for (_, book), text in ((finance, None), (health, "Sends invoices")):
            book.add(book.sheet("card:Application"), name="Billing", description=text)
        await self._hand_in(ws, finance, health)
        chosen = [finance[0], health[0]]
        preview = await _joint(ws, round_id, chosen)
        (issue,) = [i for i in preview["issues"] if i["level"] == "error"]
        assert issue["code"] == "card_in_other_file"

        left_out = await _joint(ws, round_id, chosen, decisions=[_decide(issue, "leave_out")])
        assert (left_out["errors"], left_out["created"], left_out["updated"]) == (0, 1, 0)

        decisions = [_decide(issue, "same")]
        same = await _joint(ws, round_id, chosen, decisions=decisions)
        assert same["errors"] == 0, same["issues"]
        done = await _joint(
            ws, round_id, chosen, "import", decisions=decisions, digest=same["digest"]
        )
        assert done["applied"] is True
        rows = await ws.db.execute(select(Card.description).where(Card.name == "Billing"))
        assert len(rows.scalars().all()) == 1

    async def test_the_same_one_fills_only_what_is_empty(
        self,
        both,
        departments,  # noqa: F811
        coordinator,  # noqa: F811
    ):
        ws = coordinator
        round_id, finance, _ = both
        ledger = departments["Clinics"]
        ledger_id = ledger.id  # a preview lets go of the cards the session holds
        ledger.description = "Kept"
        await ws.db.flush()
        book = finance[1]
        book.add(book.sheet("card:Application"), name="Clinics", description="Other", alias="CLN")
        await self._hand_in(ws, finance)
        first = await _joint(ws, round_id, [finance[0]])
        (issue,) = [i for i in first["issues"] if i["level"] == "error"]
        assert issue["code"] == "card_exists"
        decisions = [_decide(issue, "same")]
        preview = await _joint(ws, round_id, [finance[0]], decisions=decisions)
        assert preview["errors"] == 0
        assert "value_kept" in _codes(preview, "warning")
        done = await _joint(
            ws,
            round_id,
            [finance[0]],
            "import",
            decisions=decisions,
            digest=preview["digest"],
        )
        assert (done["applied"], done["updated"]) == (True, 1)
        row = await ws.db.get(Card, ledger_id, populate_existing=True)
        assert (row.description, row.alias) == ("Kept", "CLN")

    async def test_two_files_change_one_card_differently(
        self,
        departments,  # noqa: F811
        coordinator,  # noqa: F811
    ):
        ws = coordinator
        made = await _round(ws)
        # The section is part of the department, so both files hold its card.
        above = await _sent(ws, made["id"], departments["finance"], ["Application"])
        below = await _sent(ws, made["id"], departments["payroll"], ["Application"])
        above[1].set("Salaries", description="One")
        below[1].set("Salaries", description="Two")
        await self._hand_in(ws, above, below)
        chosen = [above[0], below[0]]
        preview = await _joint(ws, made["id"], chosen)
        (issue,) = [i for i in preview["issues"] if i["level"] == "error"]
        assert issue["code"] == "row_conflict"
        settled = await _joint(ws, made["id"], chosen, decisions=[_decide(issue, "leave_out")])
        assert (settled["errors"], settled["updated"]) == (0, 1)

        below[1].set("Salaries", description="One")
        await self._hand_in(ws, below)
        alike = await _joint(ws, made["id"], chosen)
        assert (alike["errors"], alike["updated"]) == (0, 1)

    async def test_a_new_card_outside_the_department_is_pointed_out(
        self,
        both,
        coordinator,  # noqa: F811
    ):
        ws = coordinator
        round_id, finance, _ = both
        finance[1].add(finance[1].sheet("card:Application"), name="Loose")
        await self._hand_in(ws, finance)
        preview = await _joint(ws, round_id, [finance[0]])
        (issue,) = [i for i in preview["issues"] if i["code"] == "not_linked_to_unit"]
        assert (issue["level"], issue["params"]["unit"]) == ("warning", "Finance")

    async def test_nothing_is_written_after_a_change(
        self,
        both,
        departments,  # noqa: F811
        coordinator,  # noqa: F811
    ):
        # Taken now: a preview lets go of the cards the session holds.
        path = f"/cards/{departments['Ledger'].id}"
        ws = coordinator
        round_id, finance, _ = both
        finance[1].set("Ledger", description="The books")
        await self._hand_in(ws, finance)
        preview = await _joint(ws, round_id, [finance[0]])
        await ws.call("practitioner", "PATCH", path, {"description": "Changed meanwhile"})
        done = await _joint(ws, round_id, [finance[0]], "import", digest=preview["digest"])
        assert done["applied"] is False
        read = await ws.get("practitioner", f"{BASE}/rounds/{round_id}")
        assert "imported" not in {a["status"] for a in read["assignments"]}

    async def test_what_cannot_be_imported(self, both, coordinator):  # noqa: F811
        ws = coordinator
        round_id, finance, health = both
        answer = await _joint(ws, round_id, [finance[0]], status=409)
        assert answer["detail"]["code"] == "not_returned"
        await self._hand_in(ws, finance)
        other = await _round(ws, name="Another")
        await _joint(ws, other["id"], [finance[0]], status=404)
        await _joint(ws, round_id, [], status=422)
        await ws.db.execute(CollectionFile.__table__.delete())
        answer = await _joint(ws, round_id, [finance[0]], status=409)
        assert answer["detail"]["code"] == "file_missing"


class TestProgressAndCopy:
    async def test_progress_agrees_with_the_readiness_report(
        self,
        departments,  # noqa: F811
        coordinator,  # noqa: F811
    ):
        ws = coordinator
        made = await _round(ws)
        asked = await _ask(ws, made["id"], departments["finance"], ["Application"])
        for name, state in (("Ledger", "APPROVED"), ("Salaries", "DRAFT")):
            departments[name].approval_status = state
        await ws.db.flush()
        (row,) = await ws.get("practitioner", f"{BASE}/rounds/{made['id']}/progress")
        assert (row["assignment_id"], row["cards"]) == (asked["id"], 2)
        assert (row["drafts"], row["submitted"]) == (1, 1)
        scope = await CardReadScope.load(ws.db, ws.people["practitioner"])
        report = await readiness.inventory(ws.db, scope)
        lacking = {c["id"] for c in report["cards"] if not c["ready"]}
        assert row["ready"] == int(str(departments["Ledger"].id) not in lacking)

    async def test_a_copy_asks_again_as_drafts(self, departments, coordinator):  # noqa: F811
        ws = coordinator
        made = await _round(ws)
        reader = str(ws.people["reader"].id)
        await _sent(ws, made["id"], departments["finance"], ["Application"], contact_user_id=reader)
        stopped, _ = await _sent(ws, made["id"], departments["finance"], ["Server"])
        await _step(ws, stopped, "cancel")
        await _ask(ws, made["id"], departments["health"], ["Application"])
        departments["health"].status = "ARCHIVED"
        ws.people["reader"].is_active = False
        body = {"name": "Next year", "due_date": "2028-03-31"}
        path = f"{BASE}/rounds/{made['id']}/copy"
        copy = await ws.call("practitioner", "POST", path, body, 201)
        assert (copy["assignments"], copy["left_out"]) == (1, ["Health"])
        (row,) = (await ws.get("practitioner", f"{BASE}/rounds/{copy['id']}"))["assignments"]
        assert (row["unit"]["name"], row["type_keys"], row["status"]) == (
            "Finance",
            ["Application"],
            "draft",
        )
        assert row["contact"] is None
        await ws.call("practitioner", "POST", path, {"name": "No date"}, 422)


DUE = date(2027, 3, 10)


@pytest.mark.parametrize(
    ("today", "expected"),
    [
        (date(2027, 3, 6), None),
        (date(2027, 3, 7), date(2027, 3, 7)),
        (date(2027, 3, 9), date(2027, 3, 7)),
        (DUE, DUE),
        (date(2027, 3, 16), DUE),
        (date(2027, 3, 17), date(2027, 3, 17)),
        (date(2027, 3, 25), date(2027, 3, 24)),
    ],
)
def test_reminder_days(today, expected):
    assert data_collection.reminder_day(DUE, today) == expected


class TestDaily:
    async def _row(self, ws, unit, **values) -> CollectionAssignment:
        asked = CollectionRound(name="Yearly", due_date=DUE)
        ws.db.add(asked)
        await ws.db.flush()
        row = CollectionAssignment(
            round_id=asked.id,
            unit_card_id=unit.id,
            type_keys=["Application"],
            content="current",
            contact_user_id=ws.people["reader"].id,
            **{"status": "sent", "sent_at": datetime(2027, 2, 1, tzinfo=timezone.utc), **values},
        )
        ws.db.add(row)
        await ws.db.flush()
        return row

    async def test_a_reminder_goes_out_once(self, departments, coordinator):  # noqa: F811
        ws = coordinator
        row = await self._row(ws, departments["finance"])

        async def on(day):
            found = await data_collection.due_reminders(ws.db, day)
            await ws.db.flush()
            return [m["title"] for m in found]

        assert await on(DUE - timedelta(days=4)) == []
        # The server was off on the day itself: made up for on the next one.
        assert await on(DUE - timedelta(days=2)) == ["Data collection due soon"]
        assert await on(DUE - timedelta(days=1)) == []
        assert await on(DUE) == ["Data collection due soon"]
        assert await on(DUE) == []
        assert await on(DUE + timedelta(days=7)) == ["Data collection overdue"]
        row.status = "returned"
        await ws.db.flush()
        assert await on(DUE + timedelta(days=14)) == []

    async def test_being_asked_that_day_is_reminder_enough(
        self,
        departments,  # noqa: F811
        coordinator,  # noqa: F811
    ):
        sent = datetime(2027, 3, 8, tzinfo=timezone.utc)
        await self._row(coordinator, departments["finance"], sent_at=sent)
        assert await data_collection.due_reminders(coordinator.db, date(2027, 3, 9)) == []

    async def test_files_are_deleted_after_ninety_days(
        self,
        departments,  # noqa: F811
        coordinator,  # noqa: F811
    ):
        ws = coordinator
        now = datetime(2027, 8, 1, tzinfo=timezone.utc)
        kept = {}
        for unit, ended in (("finance", 91), ("health", 89), ("payroll", None)):
            row = await self._row(
                ws,
                departments[unit],
                status="closed" if ended else "imported",
                ended_at=now - timedelta(days=ended) if ended else None,
            )
            kept[unit] = row.id
            ws.db.add(CollectionFile(assignment_id=row.id, name="a.xlsx", size=1, data=b"x"))
        await ws.db.flush()
        assert await data_collection.purge_files(ws.db, now) == 1
        left = set((await ws.db.execute(select(CollectionFile.assignment_id))).scalars())
        assert left == {kept["health"], kept["payroll"]}


class TestRunDaily:
    @pytest.fixture
    def on_this_session(self, coordinator, monkeypatch):  # noqa: F811
        @asynccontextmanager
        async def session():
            yield coordinator.db

        monkeypatch.setattr("app.database.async_session", session)
        return coordinator

    async def test_it_reminds_and_cleans_up(
        self,
        departments,  # noqa: F811
        on_this_session,
        delivered,
    ):
        ws = on_this_session
        now = datetime.now(timezone.utc)
        reader = ws.people["reader"].id
        asked = CollectionRound(name="Yearly", due_date=now.date() - timedelta(days=1))
        ws.db.add(asked)
        await ws.db.flush()
        common = {"round_id": asked.id, "type_keys": ["Application"], "content": "current"}
        late = CollectionAssignment(
            **common,
            unit_card_id=departments["finance"].id,
            contact_user_id=reader,
            status="sent",
            sent_at=now - timedelta(days=30),
        )
        # Nobody to remind: the coordinator writes to this contact.
        no_account = CollectionAssignment(
            **common,
            unit_card_id=departments["payroll"].id,
            contact_name="A colleague",
            status="sent",
            sent_at=now - timedelta(days=30),
        )
        ended = CollectionAssignment(
            **common,
            unit_card_id=departments["health"].id,
            status="closed",
            ended_at=now - timedelta(days=100),
        )
        ws.db.add_all([late, no_account, ended])
        await ws.db.flush()
        ws.db.add(CollectionFile(assignment_id=ended.id, name="a.xlsx", size=1, data=b"x"))
        kept = data_collection.link_of(late)
        ws.db.add_all(
            Todo(description="x", link=link, is_system=system)
            for link, system in (
                (kept, True),
                (f"/data-collection/{uuid.uuid4()}", True),
                (f"/data-collection/{uuid.uuid4()}", False),
                ("/cards/1", True),
            )
        )
        await ws.db.flush()
        late_id = late.id
        await data_collection.run_daily()

        assert delivered == [
            {
                "user_id": reader,
                "title": "Data collection overdue",
                "message": "Yearly: the data of Finance was due on "
                f"{(now.date() - timedelta(days=1)).isoformat()}.",
                "link": kept,
                "data": {"assignment_id": str(late_id)},
                "type": "todo_assigned",
            }
        ]
        assert await ws.db.scalar(select(func.count()).select_from(CollectionFile)) == 0
        left = [(t.link == kept, t.is_system) for t in await _todos(ws)]
        # The one of a person is theirs; the lost one of the system is gone.
        assert sorted(left) == [(False, False), (True, True)]
        assert await ws.db.scalar(select(func.count()).where(Todo.link == "/cards/1")) == 1

        await data_collection.run_daily()
        assert len(delivered) == 1


class TestWhoReadsAReturnedFile:
    async def test_the_one_who_handed_it_in(self, departments, coordinator):  # noqa: F811
        ws = coordinator
        made = await _round(ws)
        reader = str(ws.people["reader"].id)
        asked, _ = await _sent(
            ws, made["id"], departments["finance"], ["Application"], contact_user_id=reader
        )
        path = f"{BASE}/assignments/{asked['id']}/returned"
        await _return(ws, asked, (await _file(ws, asked, who="reader")).bytes(), who="reader")
        assert await self._status(ws, "reader", path) == 200
        assert await self._status(ws, "practitioner", path) == 200

        # The coordinator hands in a file with costs the contact may not see.
        with_costs = await _file(ws, asked, include_costs=True)
        await _return(ws, asked, with_costs.bytes(), name="mine.xlsx")
        (mine,) = await ws.get("reader", f"{BASE}/mine")
        assert (mine["status"], mine["file_name"]) == ("returned", None)
        await ws.refused("reader", "GET", path, None, 403, "file_restricted")
        assert await self._status(ws, "practitioner", path) == 200

    async def test_a_coordinator_without_costs(self, departments, coordinator):  # noqa: F811
        ws = coordinator
        made = await _round(ws)
        reader = str(ws.people["reader"].id)
        asked, _ = await _sent(
            ws, made["id"], departments["finance"], ["Application"], contact_user_id=reader
        )
        await _return(ws, asked, (await _file(ws, asked, who="reader")).bytes(), who="reader")
        await ws.role("practitioner", {**MANAGE, "costs.view": False})
        path = f"{BASE}/assignments/{asked['id']}/returned"
        answer = await ws.get("practitioner", path, 403)
        assert answer["detail"] == {
            "code": "file_restricted",
            "message": "This file may hold cards or costs you may not see",
        }

    async def _status(self, ws, who, path) -> int:
        await ws.db.commit()
        answer = await ws.client.get(f"/api/v1{path}", headers=ws.headers[who])
        return answer.status_code


class TestRefusedSteps:
    async def test_each_says_why(self, departments, coordinator):  # noqa: F811
        ws = coordinator
        made = await _round(ws)
        asked = await _ask(ws, made["id"], departments["finance"], ["Application"])
        assert (await _step(ws, asked, "send", 409))["detail"] == {
            "code": "contact_missing",
            "message": "Name a contact person first",
        }
        assert (await _step(ws, asked, "close", 409))["detail"] == {
            "code": "wrong_status",
            "message": "This assignment has moved on. Reload the page.",
            "status": "draft",
        }
        path = f"{BASE}/assignments/{asked['id']}"
        await ws.call("practitioner", "PATCH", path, {"contact_name": "A colleague"})
        await _step(ws, asked, "send")
        answer = await ws.call("practitioner", "DELETE", path, status=409)
        assert answer["detail"] == {
            "code": "not_draft",
            "message": "This assignment was already sent",
        }
        await ws.get("practitioner", f"{BASE}/rounds/{uuid.uuid4()}", 404)

    async def test_who_can_be_a_contact(self, departments, coordinator):  # noqa: F811
        ws = coordinator
        reader, unit = ws.people["reader"], departments["finance"]

        async def problem(person=reader, types=("Application",)):
            return await data_collection.contact_problem(ws.db, person, unit, types)

        assert await problem() is None
        assert await problem(None) == "contact_unavailable"
        await ws.role("reader", READ)
        assert await problem() == "contact_without_access"
        await ws.role("reader", {"inventory.export": True})
        assert await problem() == "contact_without_access"
        await ws.role("reader", {**READ, "inventory.export": True})
        assert await problem() is None
        reader.is_active = False
        assert await problem() == "contact_unavailable"


async def test_an_unknown_assignment_is_not_found(coordinator):  # noqa: F811
    for who in ("practitioner", "reader"):
        await coordinator.get(who, f"{BASE}/assignments/{uuid.uuid4()}/returned", 404)
