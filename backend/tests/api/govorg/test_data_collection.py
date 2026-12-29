"""Tracked data collection: rounds, assignments, one department's file (GD-51)."""

from __future__ import annotations

import uuid
from datetime import date, timedelta

import pytest
from sqlalchemy import func, select

from app.models.audit_log import AuditLogEntry
from app.models.card_type import CardType
from app.models.data_collection import CollectionAssignment, CollectionRound
from app.models.relation import Relation
from app.models.relation_type import RelationType
from app.services import semantics
from app.services.permission_service import PermissionService
from tests.api.govorg.conftest import READ
from tests.api.govorg.test_workbook import EDITOR, Book

BASE = "/data-collection"
MANAGE = {**EDITOR, "collections.manage": True}
DUE = "2027-03-31"


@pytest.fixture
async def coordinator(ws):
    await ws.role("practitioner", MANAGE)
    # The contacts: they read and export, and manage nothing.
    await ws.role("reader", {**READ, "inventory.export": True})
    return ws


async def _hide(ws, type_key: str) -> None:
    """The coordinator may no longer see this card type."""
    row = await ws.db.execute(select(CardType).where(CardType.key == type_key))
    row.scalar_one().role_permissions = {"practitioner": {"inventory.view": False}}
    await ws.db.flush()
    PermissionService.invalidate_type_permission_cache()


async def _round(ws, **values) -> dict:
    body = {"name": "Yearly inventory", "due_date": DUE, **values}
    return await ws.call("practitioner", "POST", f"{BASE}/rounds", body, 201)


async def _ask(ws, round_id, unit, types, status=201, **values):
    body = {"unit_card_id": str(unit.id), "type_keys": types, **values}
    path = f"{BASE}/rounds/{round_id}/assignments"
    return await ws.call("practitioner", "POST", path, body, status)


async def _file(ws, assignment, status=200, who="practitioner", **params) -> Book | dict:
    await ws.db.commit()
    answer = await ws.client.get(
        f"/api/v1{BASE}/assignments/{assignment['id']}/file",
        params=params,
        headers=ws.headers[who],
    )
    assert answer.status_code == status, answer.text[:400]
    return Book(ws, who, answer.content) if status == 200 else answer.json()


def _rows(book: Book, key: str) -> list[dict]:
    sheet = book.sheet(key)
    keys = [c.value for c in sheet[1]]
    rows = [dict(zip(keys, row)) for row in sheet.iter_rows(min_row=3, values_only=True)]
    return [r for r in rows if any(v is not None for v in r.values())]


def _card_names(book: Book, type_key: str) -> set[str]:
    return {r["name"] for r in _rows(book, f"card:{type_key}")}


def _keys(book: Book) -> set[str]:
    return {c.value for sheet in book.book.worksheets for c in sheet[1] if c.value}


@pytest.fixture
async def departments(coordinator):
    """Finance with a section below it, and Health, each with an application."""
    ws = coordinator
    out = {"finance": await ws.card("OrganizationalUnit", "Finance")}
    out["payroll"] = await ws.card("OrganizationalUnit", "Payroll", parent_id=out["finance"].id)
    out["health"] = await ws.card("OrganizationalUnit", "Health")
    for unit, name in (("finance", "Ledger"), ("payroll", "Salaries"), ("health", "Clinics")):
        out[name] = await ws.card("Application", name)
        await ws.link(out[unit], 159, out[name])
    out["Unowned"] = await ws.card("Application", "Unowned")
    out["Old"] = await ws.card("Application", "Old")
    ended = (date.today() - timedelta(days=30)).isoformat()
    await ws.link(out["finance"], 159, out["Old"], endOfLife=ended)
    for name in ("Ledger API", "Clinics API"):
        out[name] = await ws.card("Interface", name)
    return out


class TestRounds:
    async def test_create_change_list_and_delete(self, coordinator):
        ws = coordinator
        made = await _round(ws, name="  First  ", message="Please answer")
        assert (made["name"], made["due_date"], made["assignments"]) == ("First", DUE, 0)
        path = f"{BASE}/rounds/{made['id']}"
        await ws.call("practitioner", "PATCH", path, {"due_date": "2027-05-01"}, 204)
        read = await ws.get("practitioner", path)
        assert (read["name"], read["message"], read["due_date"]) == (
            "First",
            "Please answer",
            "2027-05-01",
        )
        await ws.call("practitioner", "PATCH", path, {"message": None}, 204)
        assert (await ws.get("practitioner", path))["message"] is None
        later = await _round(ws, name="Later", due_date="2028-01-01")
        listed = await ws.get("practitioner", f"{BASE}/rounds")
        assert [r["id"] for r in listed] == [later["id"], made["id"]]
        await ws.call("practitioner", "DELETE", path, status=204)
        await ws.get("practitioner", path, 404)

    @pytest.mark.parametrize("body", [{"name": None}, {"due_date": None}, {"status": "closed"}])
    async def test_a_wrong_change_is_refused(self, coordinator, body):
        made = await _round(coordinator)
        await coordinator.call("practitioner", "PATCH", f"{BASE}/rounds/{made['id']}", body, 422)

    @pytest.mark.parametrize("body", [{"name": " ", "due_date": DUE}, {"name": "No date"}])
    async def test_a_round_needs_a_name_and_a_date(self, coordinator, body):
        await coordinator.call("practitioner", "POST", f"{BASE}/rounds", body, 422)

    async def test_a_round_with_a_sent_assignment_stays(self, departments, coordinator):
        ws = coordinator
        made = await _round(ws)
        asked = await _ask(ws, made["id"], departments["finance"], ["Application"])
        row = await ws.db.get(CollectionAssignment, uuid.UUID(asked["id"]))
        row.status = "sent"
        await ws.refused(
            "practitioner", "DELETE", f"{BASE}/rounds/{made['id']}", None, 409, "round_in_use"
        )
        path = f"{BASE}/assignments/{asked['id']}"
        await ws.refused("practitioner", "DELETE", path, None, 409, "not_draft")
        await ws.refused("practitioner", "PATCH", path, {"content": "blank"}, 409, "not_draft")

    async def test_deleting_a_round_removes_its_drafts(self, departments, coordinator):
        ws = coordinator
        made = await _round(ws)
        await _ask(ws, made["id"], departments["finance"], ["Application"])
        await ws.call("practitioner", "DELETE", f"{BASE}/rounds/{made['id']}", status=204)
        assert await ws.db.scalar(select(func.count()).select_from(CollectionAssignment)) == 0


class TestAccess:
    async def test_every_route_needs_the_permission(self, departments, coordinator):
        ws = coordinator
        made = await _round(ws)
        asked = await _ask(ws, made["id"], departments["finance"], ["Application"])
        rounds, one = f"{BASE}/rounds", f"{BASE}/rounds/{made['id']}"
        mine = f"{BASE}/assignments/{asked['id']}"
        new = {"unit_card_id": str(departments["health"].id), "type_keys": ["Application"]}
        for method, path, body in (
            ("GET", rounds, None),
            ("POST", rounds, {"name": "X", "due_date": DUE}),
            ("GET", one, None),
            ("PATCH", one, {"name": "X"}),
            ("DELETE", one, None),
            ("POST", f"{one}/assignments", new),
            ("PATCH", mine, {"content": "blank"}),
            ("DELETE", mine, None),
            ("POST", f"{one}/copy", {"name": "X", "due_date": DUE}),
            ("GET", f"{one}/progress", None),
            ("POST", f"{one}/preview", {"assignment_ids": [asked["id"]]}),
            ("POST", f"{one}/import", {"assignment_ids": [asked["id"]], "digest": "0"}),
            ("POST", f"{mine}/send", None),
            ("POST", f"{mine}/send-back", {"comment": "X"}),
            ("POST", f"{mine}/cancel", None),
            ("POST", f"{mine}/close", None),
        ):
            await ws.call("reader", method, path, body, 403)
        # The contact may call these two, so everybody else is told nothing.
        for path in ("file", "returned"):
            await ws.call("reader", "GET", f"{mine}/{path}", status=404)
        assert await ws.db.scalar(select(func.count()).select_from(CollectionRound)) == 1

    async def test_a_file_also_needs_the_export_permission(self, departments, coordinator):
        ws = coordinator
        made = await _round(ws)
        asked = await _ask(ws, made["id"], departments["finance"], ["Application"])
        await ws.role("practitioner", {**MANAGE, "inventory.export": False})
        await _file(ws, asked, 403)

    async def test_a_hidden_unit_does_not_exist(self, departments, coordinator):
        ws = coordinator
        made = await _round(ws)
        asked = await _ask(ws, made["id"], departments["finance"], ["Application"])
        await _hide(ws, "OrganizationalUnit")
        path = f"{BASE}/assignments/{asked['id']}"
        assert (await ws.get("practitioner", f"{BASE}/rounds"))[0]["assignments"] == 0
        assert (await ws.get("practitioner", f"{BASE}/rounds/{made['id']}"))["assignments"] == []
        await ws.call("practitioner", "PATCH", path, {"content": "blank"}, 404)
        await ws.call("practitioner", "DELETE", path, status=404)
        await _file(ws, asked, 404)
        await _ask(ws, made["id"], departments["health"], ["Application"], 404)

    async def test_other_metamodels_have_no_data_collection(self, coordinator):
        semantics.use_profile(None)
        await coordinator.get("practitioner", f"{BASE}/rounds", 404)


class TestAssignments:
    async def test_a_department_is_asked(self, departments, coordinator):
        ws = coordinator
        made = await _round(ws)
        contact = ws.people["reader"]
        asked = await _ask(
            ws,
            made["id"],
            departments["finance"],
            ["Application", "Interface", "Application"],
            contact_user_id=str(contact.id),
            contact_name="Ignored",
        )
        assert asked["unit"]["name"] == "Finance"
        assert asked["type_keys"] == ["Application", "Interface"]
        assert (asked["content"], asked["include_unowned"], asked["status"]) == (
            "current",
            False,
            "draft",
        )
        # A name and an id, never the address of the person.
        assert asked["contact"] == {"id": str(contact.id), "display_name": "Reader"}
        assert asked["contact_name"] is None
        read = await ws.get("practitioner", f"{BASE}/rounds/{made['id']}")
        assert read["assignments"] == [asked]
        assert {"Application", "OrganizationalUnit"} <= set(read["ownable_types"])
        assert "Interface" not in read["ownable_types"]
        assert (await ws.get("practitioner", f"{BASE}/rounds"))[0]["assignments"] == 1

    async def test_changes(self, departments, coordinator):
        ws = coordinator
        made = await _round(ws)
        asked = await _ask(ws, made["id"], departments["finance"], ["Application"])
        path = f"{BASE}/assignments/{asked['id']}"
        named = await ws.call("practitioner", "PATCH", path, {"contact_name": "A colleague"})
        assert (named["contact"], named["contact_name"]) == (None, "A colleague")
        body = {"contact_user_id": str(ws.people["reader"].id), "type_keys": ["Interface"]}
        changed = await ws.call("practitioner", "PATCH", path, body)
        assert changed["contact"]["display_name"] == "Reader"
        assert (changed["contact_name"], changed["type_keys"]) == (None, ["Interface"])
        back = await ws.call("practitioner", "PATCH", path, {"contact_name": "Somebody"})
        assert (back["contact"], back["contact_name"]) == (None, "Somebody")
        # Its own building blocks do not count as asked twice.
        await ws.call("practitioner", "PATCH", path, {"type_keys": ["Interface", "Server"]})
        for wrong in ({"type_keys": []}, {"content": None}, {"content": "all"}, {"status": "sent"}):
            await ws.call("practitioner", "PATCH", path, wrong, 422)
        await ws.call("practitioner", "DELETE", path, status=204)
        await ws.call("practitioner", "DELETE", path, status=404)

    async def test_nothing_is_asked_twice_of_one_department(self, departments, coordinator):
        ws = coordinator
        made = await _round(ws)
        first = await _ask(ws, made["id"], departments["finance"], ["Application"])
        answer = await _ask(ws, made["id"], departments["finance"], ["Server", "Application"], 409)
        assert answer["detail"]["code"] == "already_assigned"
        assert answer["detail"]["types"] == ["Application"]
        second = await _ask(ws, made["id"], departments["finance"], ["Server"])
        await ws.refused(
            "practitioner",
            "PATCH",
            f"{BASE}/assignments/{second['id']}",
            {"type_keys": ["Application"]},
            409,
            "already_assigned",
        )
        await _ask(ws, made["id"], departments["health"], ["Application"])
        other = await _round(ws, name="Another")
        await _ask(ws, other["id"], departments["finance"], ["Application"])
        row = await ws.db.get(CollectionAssignment, uuid.UUID(first["id"]))
        row.status = "cancelled"
        await _ask(ws, made["id"], departments["finance"], ["Application"])

    async def test_wrong_input_is_refused(self, departments, coordinator):
        ws = coordinator
        made = await _round(ws)
        finance = departments["finance"]
        answer = await _ask(ws, made["id"], finance, ["Application", "Nonsense"], 422)
        assert answer["detail"]["code"] == "type_unavailable"
        assert "Nonsense" in answer["detail"]["message"]
        await _ask(ws, made["id"], finance, [], 422)
        await _ask(ws, made["id"], departments["Ledger"], ["Application"], 404)
        await _ask(ws, uuid.uuid4(), finance, ["Application"], 404)
        nobody = str(uuid.uuid4())
        answer = await _ask(ws, made["id"], finance, ["Server"], 422, contact_user_id=nobody)
        assert answer["detail"]["code"] == "contact_unavailable"
        ws.people["reader"].is_active = False
        gone = str(ws.people["reader"].id)
        await _ask(ws, made["id"], finance, ["Server"], 422, contact_user_id=gone)
        finance.status = "ARCHIVED"
        await _ask(ws, made["id"], finance, ["Application"], 404)

    async def test_a_hidden_building_block_cannot_be_asked_for(self, departments, coordinator):
        ws = coordinator
        made = await _round(ws)
        await _hide(ws, "Server")
        answer = await _ask(ws, made["id"], departments["finance"], ["Server"], 422)
        assert answer["detail"]["code"] == "type_unavailable"


class TestFile:
    async def _asked(self, ws, departments, unit="finance", **values):
        made = await _round(ws)
        return await _ask(ws, made["id"], departments[unit], ["Application", "Interface"], **values)

    async def test_only_the_cards_of_the_department(self, departments, coordinator):
        book = await _file(coordinator, await self._asked(coordinator, departments))
        # Its own and those of the section below; not another department's,
        # nobody's, or one it owned until last month.
        assert _card_names(book, "Application") == {"Ledger", "Salaries"}
        assert _card_names(book, "Interface") == set()
        text = str([list(s.iter_rows(values_only=True)) for s in book.book.worksheets])
        assert "Clinics" not in text and "Health" not in text

    async def test_a_section_does_not_get_the_cards_above_it(self, departments, coordinator):
        book = await _file(coordinator, await self._asked(coordinator, departments, "payroll"))
        assert _card_names(book, "Application") == {"Salaries"}

    async def test_the_unit_and_its_sections_are_its_own(self, departments, coordinator):
        made = await _round(coordinator)
        asked = await _ask(coordinator, made["id"], departments["finance"], ["OrganizationalUnit"])
        book = await _file(coordinator, asked)
        assert _card_names(book, "OrganizationalUnit") == {"Finance", "Payroll"}

    async def test_cards_nobody_can_own_come_only_when_asked_for(self, departments, coordinator):
        ws = coordinator
        rows = await ws.db.execute(
            select(RelationType.key).where(
                RelationType.source_type_key == "Application",
                RelationType.target_type_key == "Interface",
                RelationType.is_hidden.is_(False),
            )
        )
        key = rows.scalars().first()
        assert key
        for app in ("Ledger", "Clinics"):
            ws.db.add(
                Relation(
                    type=key,
                    source_id=departments[app].id,
                    target_id=departments[f"{app} API"].id,
                    attributes={},
                    lifecycle={},
                )
            )
        asked = await self._asked(ws, departments, include_unowned=True)
        book = await _file(ws, asked)
        assert _card_names(book, "Interface") == {"Ledger API", "Clinics API"}
        links = [(r["source"], r["target"]) for r in _rows(book, "relationships")]
        assert ("Ledger", "Ledger API") in links
        # The interface is in the file, the other department's application is not.
        assert not any("Clinics" == source for source, _ in links)

    async def test_a_blank_file_holds_no_card(self, departments, coordinator):
        asked = await self._asked(coordinator, departments, content="blank", include_unowned=True)
        book = await _file(coordinator, asked)
        assert _card_names(book, "Application") == set() == _card_names(book, "Interface")

    async def test_it_says_whose_it_is(self, departments, coordinator):
        asked = await self._asked(coordinator, departments)
        for lang in ("en", "ar"):
            book = await _file(coordinator, asked, lang=lang)
            guide = book.sheet("guide")
            assert guide.cell(1, 2).value == asked["id"]
            assert guide.row_dimensions[1].hidden
            assert "Finance" in guide.cell(2, 1).value

    async def test_an_untouched_file_changes_nothing(self, departments, coordinator):
        book = await _file(coordinator, await self._asked(coordinator, departments))
        result = await book.send("preview")
        assert (result["issues"], result["created"], result["updated"]) == ([], 0, 0)
        assert result["unchanged"] >= 2

    async def test_a_filled_file_is_imported_like_any_other(self, departments, coordinator):
        book = await _file(coordinator, await self._asked(coordinator, departments))
        book.set("Ledger", description="The books")
        data = book.bytes()
        preview = await book.send("preview", data=data)
        assert (preview["updated"], preview["errors"]) == (1, 0), preview["issues"]
        done = await book.send("import", data=data, digest=preview["digest"])
        assert done["applied"] is True

    async def test_the_download_is_recorded(self, departments, coordinator):
        ws = coordinator
        await _file(ws, await self._asked(ws, departments))
        entry = (
            await ws.db.execute(
                select(AuditLogEntry).where(AuditLogEntry.action == "access.export.govorg_workbook")
            )
        ).scalar_one()
        context = entry.details["context"]
        assert (context["department"], context["cards"]) == ("Finance", 2)
        assert context["costs_included"] is False

    async def test_an_archived_department_has_no_file(self, departments, coordinator):
        asked = await self._asked(coordinator, departments)
        departments["finance"].status = "ARCHIVED"
        answer = await _file(coordinator, asked, 409)
        assert answer["detail"]["code"] == "unit_unavailable"

    async def test_a_building_block_hidden_since_then(self, departments, coordinator):
        asked = await self._asked(coordinator, departments)
        await _hide(coordinator, "Interface")
        answer = await _file(coordinator, asked, 422)
        assert answer["detail"]["code"] == "type_unavailable"

    async def test_costs_are_left_out_unless_asked_for(self, departments, coordinator):
        ws = coordinator
        cost, extra = "attributes.budget", "attributes.incrementalAnnualCost"
        project = await ws.card("Project", "Move", {"budget": 7654321})
        cloud = await ws.card("CloudEnvironment", "Cloud")
        await ws.link(departments["finance"], 6, project)
        await ws.link(project, 285, cloud, {"incrementalAnnualCost": 1234567})
        made = await _round(ws)
        asked = await _ask(ws, made["id"], departments["finance"], ["Project"])

        without = await _file(ws, asked)
        assert _card_names(without, "Project") == {"Move"}
        assert not {cost, extra} & _keys(without)
        text = str([list(s.iter_rows(values_only=True)) for s in without.book.worksheets])
        assert "7654321" not in text and "1234567" not in text
        assert (await without.send("preview"))["issues"] == []

        full = await _file(ws, asked, include_costs=True)
        assert _rows(full, "card:Project")[0][cost] == 7654321
        assert 1234567 in [r.get(extra) for r in _rows(full, "relationships")]

        # Asking does not show a cost the coordinator may not see.
        await ws.role("practitioner", {**MANAGE, "costs.view": False})
        still = await _file(ws, asked, include_costs=True)
        assert cost not in _keys(still)
        assert 1234567 not in [r.get(extra) for r in _rows(still, "relationships")]
