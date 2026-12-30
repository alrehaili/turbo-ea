"""Importing returned files together, in detail: what a decision fills, what it
keeps, and what stops the import (GD-51)."""

from __future__ import annotations

import pytest
from sqlalchemy import select

from app.api.v1 import data_collection as routes
from app.models.card import Card
from app.models.relation import Relation
from app.services.govorg_workbook import importer
from app.services.permission_service import PermissionService
from tests.api.govorg.test_data_collection import (  # noqa: F401  (fixtures)
    BASE,
    MANAGE,
    _file,
    _round,
    coordinator,
    departments,
)
from tests.api.govorg.test_data_collection_steps import (  # noqa: F401  (fixtures)
    _codes,
    _decide,
    _joint,
    _return,
    _sent,
    delivered,
)

APPS = "card:Application"
COST = "attributes__annualOperatingCost"


class Pair:
    """Finance and Health, both asked for their applications."""

    def __init__(self, ws, round_id, finance, health):
        self.ws, self.round_id = ws, round_id
        (self.finance, self.f_book), (self.health, self.h_book) = finance, health
        self.both = [self.finance, self.health]

    def add(self, finance: dict | None = None, health: dict | None = None):
        for book, values in ((self.f_book, finance), (self.h_book, health)):
            if values is not None:
                book.add(book.sheet(APPS), **values)

    async def hand_in(self):
        await _return(self.ws, self.finance, self.f_book.bytes())
        await _return(self.ws, self.health, self.h_book.bytes())

    async def preview(self, *decisions, files=None, **values):
        return await _joint(
            self.ws, self.round_id, files or self.both, decisions=list(decisions), **values
        )

    async def write(self, digest, *decisions, files=None):
        return await _joint(
            self.ws,
            self.round_id,
            files or self.both,
            "import",
            decisions=list(decisions),
            digest=digest,
        )

    async def settle(self, action="same"):
        """Decide the one open problem, and import."""
        (issue,) = _errors(await self.preview())
        decision = _decide(issue, action)
        preview = await self.preview(decision)
        assert preview["errors"] == 0, preview["issues"]
        done = await self.write(preview["digest"], decision)
        assert done["applied"] is True, done["issues"]
        return issue, preview

    async def card(self, name: str) -> Card:
        found = await self.ws.db.execute(
            select(Card).where(Card.name == name).execution_options(populate_existing=True)
        )
        return found.scalar_one()


def _errors(result) -> list[dict]:
    return [i for i in result["issues"] if i["level"] == "error"]


def _kept(result) -> list[tuple]:
    return [
        (i["column"]["en"], i["params"]["stored"], i["params"]["value"])
        for i in result["issues"]
        if i["code"] == "value_kept"
    ]


def _values(change) -> dict:
    return {f["column"]["en"]: (f["old"], f["new"]) for f in change["fields"]}


@pytest.fixture
async def pair(departments, coordinator):  # noqa: F811
    ws = coordinator
    made = await _round(ws)
    return Pair(
        ws,
        made["id"],
        await _sent(ws, made["id"], departments["finance"], ["Application"]),
        await _sent(ws, made["id"], departments["health"], ["Application"]),
    )


class TestOneNewCardInTwoFiles:
    async def test_the_second_file_fills_what_the_first_left_empty(self, pair):
        # The files are read in the order of their assignments' random ids, so the
        # file read first gets the row without an alias, whichever that is.
        rows = [
            {"name": "Billing", "description": "Invoices"},
            {"name": "billing", "description": "Bills", "alias": "BIL"},
        ]
        if pair.health["id"] < pair.finance["id"]:
            rows.reverse()
        pair.add(*rows)
        await pair.hand_in()
        issue, preview = await pair.settle()
        assert issue["code"] == "card_in_other_file"
        first, second = preview["changes"]
        names = {pair.finance["id"]: "Finance", pair.health["id"]: "Health"}
        assert issue["file"] == second["file"]
        assert issue["params"] == {
            "name": first["name"],
            "sheet": f"{first['sheet']} ({names[first['file']]})",
            "other": first["row"],
        }
        assert (first["action"], second["action"]) == ("create", "update")
        ((_, stored, refused),) = _kept(preview)
        assert (stored, refused) == ("Invoices", "Bills")
        billing = await pair.card(first["name"])
        assert (billing.description, billing.alias) == (stored, "BIL")

    async def test_a_successor_only_one_file_names(self, pair, departments):  # noqa: F811
        ledger = departments["Ledger"].id
        pair.add({"name": "Billing", "successor": "Ledger"}, {"name": "Billing"})
        await pair.hand_in()
        _, preview = await pair.settle()
        assert _kept(preview) == []
        assert (await pair.card("Billing")).successor_id == ledger

    async def test_two_different_successors_keep_the_first(self, pair):
        """It used to be reported as filled, and the first one was written over it."""
        pair.add(
            {"name": "Billing", "successor": "Ledger"},
            {"name": "Billing", "successor": "Clinics"},
        )
        await pair.hand_in()
        _, preview = await pair.settle()
        ((column, stored, refused),) = _kept(preview)
        assert column == "Successor"
        assert {stored, refused} == {"Ledger", "Clinics"}
        assert [c["action"] for c in preview["changes"]] == ["create"]
        written = (await pair.card("Billing")).successor_id
        assert written == (await pair.card(stored)).id

    async def test_left_out(self, pair):
        pair.add({"name": "Billing"}, {"name": "Billing", "alias": "BIL"})
        await pair.hand_in()
        before = (await pair.preview())["unchanged"]
        issue, preview = await pair.settle("leave_out")
        assert preview["unchanged"] == before + 1
        assert (await pair.ws.db.execute(select(Card).where(Card.name == "Billing"))).scalar_one()


class TestACardAlreadyRecorded:
    async def test_the_successor_is_filled_when_there_is_none(
        self,
        pair,
        departments,  # noqa: F811
    ):
        ledger = departments["Ledger"].id
        pair.add({"name": "Clinics", "successor": "Ledger"})
        await pair.hand_in()
        issue, preview = await pair.settle()
        assert (issue["code"], issue["params"]["name"]) == ("card_exists", "Clinics")
        (change,) = preview["changes"]
        assert (change["kind"], change["action"], change["name"]) == ("card", "update", "Clinics")
        assert change["file"] == pair.finance["id"]
        assert _values(change) == {"Successor": (None, "Ledger")}
        assert (await pair.card("Clinics")).successor_id == ledger

    async def test_a_successor_already_there_stays(self, pair, departments):  # noqa: F811
        departments["Clinics"].successor_id = departments["Ledger"].id
        ledger = departments["Ledger"].id
        await pair.ws.db.flush()
        pair.add({"name": "Clinics", "successor": "Salaries"})
        await pair.hand_in()
        _, preview = await pair.settle()
        assert _kept(preview) == [("Successor", "Ledger", "Salaries")]
        assert preview["changes"] == []
        assert (await pair.card("Clinics")).successor_id == ledger

    async def test_the_same_successor_says_nothing_new(self, pair, departments):  # noqa: F811
        departments["Clinics"].successor_id = departments["Ledger"].id
        await pair.ws.db.flush()
        pair.add({"name": "Clinics", "successor": "Ledger"})
        await pair.hand_in()
        _, preview = await pair.settle()
        assert (_kept(preview), preview["changes"]) == ([], [])

    async def test_an_unknown_successor_stops_it(self, pair):
        pair.add({"name": "Clinics", "successor": "Nowhere"})
        await pair.hand_in()
        (issue,) = _errors(await pair.preview())
        after = await pair.preview(_decide(issue, "same"))
        assert _codes(after) == ["reference_missing"]
        assert after["changes"] == []

    async def test_a_field_is_added_beside_the_others(self, pair, departments):  # noqa: F811
        departments["Clinics"].attributes = {"annualOperatingCost": 5}
        await pair.ws.db.flush()
        pair.f_book = await _file(pair.ws, pair.finance, include_costs=True)
        pair.add({"name": "Clinics", "lifecycle__active": "2024-01-01", COST: 9})
        await pair.hand_in()
        _, preview = await pair.settle()
        assert [(stored, value) for _, stored, value in _kept(preview)] == [("5", "9")]
        clinics = await pair.card("Clinics")
        assert clinics.attributes["annualOperatingCost"] == 5
        assert clinics.lifecycle["active"] == "2024-01-01"

    async def test_a_hidden_amount_is_refused_before_it_is_compared(
        self,
        pair,
        departments,  # noqa: F811
    ):
        departments["Clinics"].attributes = {"annualOperatingCost": 850000}
        await pair.ws.db.flush()
        # Handed in from a full file, whose sheet has the column.
        book = await _file(pair.ws, pair.finance, include_costs=True)
        book.add(book.sheet(APPS), name="Clinics", **{COST: 850000})
        pair.f_book = book
        await pair.hand_in()
        (issue,) = _errors(await pair.preview())
        await pair.ws.role("practitioner", {**MANAGE, "costs.view": False})
        after = await pair.preview(_decide(issue, "same"))
        assert "cost_not_allowed" in _codes(after)
        assert _kept(after) == []

    async def test_without_the_right_to_edit(self, pair):
        pair.add({"name": "Clinics", "alias": "CLN"})
        await pair.hand_in()
        (issue,) = _errors(await pair.preview())
        await pair.ws.role("practitioner", {**MANAGE, "inventory.edit": False})
        after = await pair.preview(_decide(issue, "same"))
        assert len(_errors(after)) == 1
        assert after["changes"] == []


class TestRelationshipsInTwoFiles:
    async def _link(self, ws, source, target) -> Relation:
        found = await ws.db.execute(
            select(Relation)
            .where(Relation.source_id == source, Relation.target_id == target)
            .execution_options(populate_existing=True)
        )
        return found.scalar_one()

    async def test_one_already_recorded(self, pair, departments):  # noqa: F811
        ws, owns = pair.ws, pair.ws.rel["REL-159"]
        ids = departments["health"].id, departments["Clinics"].id
        (await self._link(ws, *ids)).description = "Runs it"
        await ws.db.flush()
        sheet = pair.f_book.sheet("relationships")
        # Nothing new needs no decision.
        pair.f_book.add(sheet, type=owns, source="Health", target="Clinics")
        await pair.hand_in()
        assert (await pair.preview())["errors"] == 0

        row = sheet.max_row
        pair.f_book.fill(sheet, row, {"description": "Owns it"})
        await pair.hand_in()
        (issue,) = _errors(await pair.preview())
        assert (issue["code"], issue["row"]) == ("relationship_exists", row)
        left_out = await pair.preview(_decide(issue, "leave_out"))
        assert (left_out["errors"], left_out["changes"]) == (0, [])

        _, preview = await pair.settle()
        ((_, stored, value),) = _kept(preview)
        assert (stored, value) == ("Runs it", "Owns it")
        assert preview["changes"] == []
        assert (await self._link(ws, *ids)).description == "Runs it"

    async def test_an_empty_one_is_filled(self, pair, departments):  # noqa: F811
        ws, owns = pair.ws, pair.ws.rel["REL-159"]
        ids = departments["health"].id, departments["Clinics"].id
        pair.f_book.add(
            pair.f_book.sheet("relationships"),
            type=owns,
            source="Health",
            target="Clinics",
            description="Owns it",
        )
        await pair.hand_in()
        _, preview = await pair.settle()
        assert _kept(preview) == []
        (change,) = preview["changes"]
        assert (change["kind"], change["action"]) == ("relationship", "update")
        assert change["name"] == "Health → Clinics"
        assert _values(change) == {"Description": (None, "Owns it")}
        assert (await self._link(ws, *ids)).description == "Owns it"

    async def test_a_new_one_in_both_files(self, pair, departments):  # noqa: F811
        ws, owns = pair.ws, pair.ws.rel["REL-159"]
        ids = departments["health"].id, departments["Unowned"].id
        for book in (pair.f_book, pair.h_book):
            book.add(book.sheet("relationships"), type=owns, source="Health", target="Unowned")
        await pair.hand_in()
        alike = await pair.preview()
        assert (alike["errors"], alike["created"]) == (0, 1)

        sheet = pair.h_book.sheet("relationships")
        pair.h_book.fill(sheet, sheet.max_row, {"description": "Ours"})
        await pair.hand_in()
        (issue,) = _errors(await pair.preview())
        assert issue["code"] == "row_conflict"
        await pair.settle("leave_out")
        assert await self._link(ws, *ids)

    async def test_twice_in_one_file_is_a_mistake(self, pair):
        sheet = pair.f_book.sheet("relationships")
        for _ in range(2):
            pair.f_book.add(sheet, type=pair.ws.rel["REL-159"], source="Health", target="Unowned")
        await pair.hand_in()
        (issue,) = _errors(await pair.preview())
        assert (issue["code"], issue["file"]) == ("row_repeated", pair.finance["id"])
        assert issue["params"] == {"other": sheet.max_row - 1}

    async def test_a_link_to_the_unit_or_below_it_counts(self, pair):
        pair.add({"name": "Pay slips"}, {"name": "Charts"})
        for book, unit, name in (
            (pair.f_book, "Finance / Payroll", "Pay slips"),
            (pair.h_book, "Finance", "Charts"),
        ):
            links = book.sheet("relationships")
            book.add(links, type=pair.ws.rel["REL-159"], source=unit, target=name)
        await pair.hand_in()
        preview = await pair.preview()
        assert preview["errors"] == 0, preview["issues"]
        found = [i for i in preview["issues"] if i["code"] == "not_linked_to_unit"]
        # Charts belongs to Finance, but Health handed it in.
        assert [(i["file"], i["params"]) for i in found] == [
            (pair.health["id"], {"unit": "Health"})
        ]


class TestTwoFilesChangeOneCard:
    async def test_the_problem_names_the_other_file(
        self,
        departments,  # noqa: F811
        coordinator,  # noqa: F811
    ):
        ws = coordinator
        made = await _round(ws)
        above = await _sent(ws, made["id"], departments["finance"], ["Application"])
        below = await _sent(ws, made["id"], departments["payroll"], ["Application"])
        names = {above[0]["id"]: "Finance", below[0]["id"]: "Payroll"}
        rows = {}
        for (asked, book), text in ((above, "One"), (below, "Two")):
            book.set("Salaries", description=text)
            rows[asked["id"]] = book.cards("Salaries")[1]
            await _return(ws, asked, book.bytes())
        preview = await _joint(ws, made["id"], [above[0], below[0]])
        (issue,) = _errors(preview)
        (first,) = set(names) - {issue["file"]}
        assert issue["params"] == {
            "other": rows[first],
            "sheet": f"{issue['sheet']} ({names[first]})",
        }
        assert issue["row"] == rows[issue["file"]]


class TestRefusals:
    async def test_too_large_together(self, pair, monkeypatch):
        await pair.hand_in()
        monkeypatch.setattr(routes, "MAX_JOINT_BYTES", len(pair.f_book.bytes()) + 10)
        answer = await pair.preview(status=422)
        assert answer["detail"] == {
            "code": "too_many_files",
            "message": "These files are too large to import together",
        }
        monkeypatch.undo()
        monkeypatch.setattr(importer, "MAX_ROWS", 5)
        answer = await pair.preview(status=422)
        assert answer["detail"]["code"] == "too_large"

    async def test_a_file_that_is_gone_or_was_replaced(self, pair, monkeypatch):
        await pair.hand_in()
        preview = await pair.preview()
        read = importer.combine

        # Replaced between reading the files and taking the lock.
        original = routes._returned

        async def replaced(db, *args, lock):
            if lock:
                await db.execute(
                    routes.CollectionFile.__table__.update().values(
                        id=routes.func.gen_random_uuid()
                    )
                )
            return await original(db, *args, lock=lock)

        monkeypatch.setattr(routes, "_returned", replaced)
        answer = await _joint(
            pair.ws, pair.round_id, pair.both, "import", 409, digest=preview["digest"]
        )
        assert answer["detail"]["code"] == "file_replaced"
        assert importer.combine is read

    async def test_a_round_or_type_that_is_not_visible(self, pair):
        await pair.hand_in()
        await pair.ws.role("practitioner", {"collections.manage": True})
        PermissionService.invalidate_type_permission_cache()
        await pair.preview(status=403)

    async def test_a_wrong_digest_writes_nothing(self, pair):
        pair.add({"name": "Billing"})
        await pair.hand_in()
        done = await pair.write("0" * 64)
        assert (done["applied"], done["created"]) == (False, 1)
        found = await pair.ws.db.execute(select(Card).where(Card.name == "Billing"))
        assert found.scalar_one_or_none() is None
        round_ = await pair.ws.get("practitioner", f"{BASE}/rounds/{pair.round_id}")
        assert {a["status"] for a in round_["assignments"]} == {"returned"}


def _book(digest: str, rows: int = 1) -> importer.RawWorkbook:
    row = importer.RawRow("Applications", 3, {"name": "A"})
    sheet = importer.RawSheet(APPS, "Applications", ["name"], [], [row] * rows)
    return importer.RawWorkbook(digest, [sheet])


class TestCombine:
    def test_every_row_and_sheet_knows_its_file(self):
        made = importer.combine({"a": _book("1"), "b": _book("2")})
        assert [s.file for s in made.sheets] == ["a", "b"]
        assert [r.place for s in made.sheets for r in s.rows] == [
            ("a", "Applications", 3),
            ("b", "Applications", 3),
        ]
        assert made.assignment is None

    def test_the_digest_follows_the_files_and_which_is_whose(self):
        one, two = _book("1"), _book("2")
        digests = {
            importer.combine(files).digest
            for files in ({"a": one, "b": two}, {"a": two, "b": one}, {"a": one}, {"b": one})
        }
        assert len(digests) == 4
        assert len(importer.combine({"a": one}).digest) == 64

    def test_the_limit_counts_all_files(self, monkeypatch):
        monkeypatch.setattr(importer, "MAX_ROWS", 4)
        importer.combine({"a": _book("1", 2), "b": _book("2", 2)})
        with pytest.raises(importer.NotAWorkbookError) as refused:
            importer.combine({"a": _book("1", 2), "b": _book("2", 3)})
        assert refused.value.code == "too_large"
        assert str(refused.value) == "The workbooks have more than 4 rows"
