"""The Excel workbook of the GovOrg metamodel: export, preview, import (GD-29, GD-30)."""

from __future__ import annotations

import io
from datetime import timedelta

import pytest
from openpyxl import load_workbook
from sqlalchemy import func, select

from app.models.audit_log import AuditLogEntry
from app.models.card import Card
from app.models.relation import Relation
from app.services import semantics
from tests.api.govorg.test_reports import _hide

BASE = "/api/v1/govorg-workbook"
EDITOR = {
    "inventory.view": True,
    "inventory.export": True,
    "inventory.create": True,
    "inventory.edit": True,
    "relations.manage": True,
    "costs.view": True,
}


class Book:
    """An exported workbook a test changes and sends back."""

    def __init__(self, ws, who: str, data: bytes):
        self.ws, self.who, self.data = ws, who, data
        self.book = load_workbook(io.BytesIO(data))

    def sheet(self, key: str):
        return next(s for s in self.book.worksheets if key in [c.value for c in s[1]])

    def cards(self, name: str):
        """The sheet that holds the card, and its row."""
        for sheet in self.book.worksheets:
            keys = [c.value for c in sheet[1]]
            if "name" not in keys:
                continue
            for row in range(3, sheet.max_row + 1):
                if sheet.cell(row, keys.index("name") + 1).value == name:
                    return sheet, row
        raise AssertionError(name)

    def set(self, name: str, /, **values):
        sheet, row = self.cards(name)
        self.fill(sheet, row, values)
        return sheet

    def fill(self, sheet, row: int, values: dict):
        keys = [c.value for c in sheet[1]]
        for key, value in values.items():
            key = key.replace("__", ".")
            sheet.cell(row, keys.index(key) + 1).value = value

    def add(self, sheet, **values):
        row = max(3, sheet.max_row + 1)
        self.fill(sheet, row, values)
        return row

    def bytes(self) -> bytes:
        out = io.BytesIO()
        self.book.save(out)
        return out.getvalue()

    async def send(self, action: str, status: int = 200, data: bytes | None = None, **form):
        await self.ws.db.commit()
        answer = await self.ws.client.post(
            f"{BASE}/{action}",
            files={"file": ("book.xlsx", self.bytes() if data is None else data)},
            data=form,
            headers=self.ws.headers[self.who],
        )
        assert answer.status_code == status, answer.text[:600]
        self.ws.db.expire_all()
        for person in self.ws.people.values():
            await self.ws.db.refresh(person)
        return answer.json()


@pytest.fixture
async def editor(ws):
    await ws.role("practitioner", EDITOR)
    return ws


async def _export(
    ws, who="practitioner", lang="en", status=200, types=(), blank=False
) -> Book | None:
    await ws.db.commit()
    answer = await ws.client.get(
        f"{BASE}/export",
        params={"lang": lang, "blank": blank, "types": list(types)},
        headers=ws.headers[who],
    )
    assert answer.status_code == status, answer.text[:300]
    return Book(ws, who, answer.content) if status == 200 else None


async def _counts(ws):
    cards = await ws.db.scalar(select(func.count()).select_from(Card))
    links = await ws.db.scalar(select(func.count()).select_from(Relation))
    return cards, links


def _codes(result) -> set[str]:
    return {issue["code"] for issue in result["issues"] if issue["level"] == "error"}


class TestRoundTrip:
    @pytest.mark.parametrize("lang", ["en", "ar"])
    async def test_an_untouched_export_changes_nothing(self, editor, sample, lang):
        book = await _export(editor, lang=lang)
        result = await book.send("preview", lang=lang)
        assert result["issues"] == []
        assert (result["created"], result["updated"], result["errors"]) == (0, 0, 0)
        assert result["unchanged"] >= len(sample)
        # Read in the other language too: only the keys of row 1 count.
        other = await book.send("preview", lang="ar" if lang == "en" else "en")
        assert (other["created"], other["updated"], other["errors"]) == (0, 0, 0)

    async def test_preview_writes_nothing_and_import_does_what_it_said(self, editor, sample):
        before = await _counts(editor)
        book = await _export(editor)
        sheet = book.set("Integration Hub", description="Connects every platform")
        book.add(sheet, name="Archive", description="Old records", attributes__appLayer=None)
        data = book.bytes()  # one file for all three: the digest covers its bytes
        preview = await book.send("preview", data=data)
        assert _codes(preview) == set(), preview["issues"][:5]
        assert (preview["created"], preview["updated"]) == (1, 1)
        assert await _counts(editor) == before

        stale = await book.send("import", data=data, digest="0" * 64)
        assert stale["applied"] is False
        assert await _counts(editor) == before
        done = await book.send("import", data=data, digest=preview["digest"])
        assert done["applied"] is True
        assert done["changes"] == preview["changes"]
        assert await _counts(editor) == (before[0] + 1, before[1])
        hub = await editor.db.scalar(select(Card).where(Card.name == "Integration Hub"))
        assert hub.description == "Connects every platform"

        # The old file is refused for the row it changed.
        # now() stands still inside the test's one transaction, so move it by hand.
        hub.updated_at = hub.updated_at + timedelta(seconds=1)
        await editor.db.flush()
        again = book.set("Integration Hub", description="Another text")
        assert again is not None
        assert "changed_since_export" in _codes(await book.send("preview"))

    async def test_an_empty_cell_and_a_missing_row_mean_nothing(self, editor, sample):
        book = await _export(editor)
        sheet, row = book.cards("Licensing Platform")
        book.fill(sheet, row, {"attributes.businessFit": None, "alias": None})
        other, gone = book.cards("PostgreSQL 13")
        other.delete_rows(gone)
        result = await book.send("preview")
        assert (result["created"], result["updated"], result["errors"]) == (0, 0, 0)
        book.fill(sheet, row, {"attributes.criticality": "[clear]"})
        result = await book.send("preview")
        assert result["updated"] + result["errors"] == 1


class TestCollector:
    """A workbook for chosen building blocks only."""

    @staticmethod
    def _sheets(book: Book) -> set[str]:
        keys = {c.value for s in book.book.worksheets for c in s[1] if c.value}
        return {k.removeprefix("card:") for k in keys if k.startswith("card:")}

    @staticmethod
    def _rows(sheet) -> list[dict]:
        keys = [c.value for c in sheet[1]]
        return [dict(zip(keys, r)) for r in sheet.iter_rows(min_row=3, values_only=True) if any(r)]

    @pytest.mark.parametrize("lang", ["en", "ar"])
    async def test_holds_the_chosen_blocks_and_what_touches_them(self, editor, sample, lang):
        book = await _export(editor, lang=lang, types=["Application", "Server"])
        assert self._sheets(book) == {"Application", "Server"}
        wanted = {c.id for c in sample.values() if c.type in ("Application", "Server")}
        links = (await editor.db.execute(select(Relation))).scalars().all()
        touching = {str(x.id) for x in links if {x.source_id, x.target_id} & wanted}
        rows = self._rows(book.sheet("relationships"))
        assert {r["relationships"] for r in rows} == touching
        assert 0 < len(touching) < len(links)
        # Both ends are named, the one outside the collector included.
        assert all(r["source"] and r["target"] for r in rows)
        result = await book.send("preview", lang=lang)
        assert result["issues"] == []
        assert (result["created"], result["updated"], result["errors"]) == (0, 0, 0)

    async def test_offers_only_relationships_that_touch_them(self, editor, sample):
        book = await _export(editor, types=["Vision"])
        full = await _export(editor)
        lists = [c.value for column in book.book["Lists"].iter_cols() for c in column if c.value]
        offered = [v for v in lists if str(v).count(" | ") == 2]
        assert offered and all("Vision" in v.split(" | ") for v in offered)
        assert len(list(book.sheet("relationships")[1])) < len(list(full.sheet("relationships")[1]))
        assert "only the building blocks" in book.book.worksheets[0]["A2"].value
        assert "only the building blocks" not in full.book.worksheets[0]["A2"].value

    async def test_a_filled_blank_one_is_imported(self, editor, sample):
        before = await _counts(editor)
        book = await _export(editor, types=["Application"], blank=True)
        sheet = book.sheet("card:Application")
        assert self._rows(sheet) == [] and self._rows(book.sheet("relationships")) == []
        book.add(sheet, name="Collected Application", description="From a department")
        data = book.bytes()
        preview = await book.send("preview", data=data)
        assert (preview["created"], preview["errors"]) == (1, 0), preview["issues"][:5]
        done = await book.send("import", data=data, digest=preview["digest"])
        assert done["applied"] is True
        assert await _counts(editor) == (before[0] + 1, before[1])

    async def test_refuses_a_block_the_reader_does_not_have(self, editor, sample):
        await editor.role("reader", EDITOR)
        await _hide(editor, "Server")
        await editor.db.commit()
        # A hidden one and an invented one get the same answer.
        for key in ("Server", "NoSuchType"):
            answer = await editor.client.get(
                f"{BASE}/export",
                params={"types": ["Application", key]},
                headers=editor.headers["reader"],
            )
            assert answer.status_code == 422
            assert answer.json()["detail"] == {
                "code": "type_unavailable",
                "message": f"These building blocks are not available: {key}",
            }
        await _export(editor, "outsider", status=403, types=["Application"])

    async def test_is_recorded_with_its_blocks(self, editor, sample):
        await _export(editor, types=["Server", "Application"])
        await _export(editor)
        rows = await editor.db.execute(
            select(AuditLogEntry.details).where(
                AuditLogEntry.action == "access.export.govorg_workbook"
            )
        )
        recorded = [d["context"].get("building_blocks") for d in rows.scalars()]
        assert len(recorded) == 2
        assert None in recorded and ["Application", "Server"] in recorded


class TestGuidance:
    """The sheets and hints that let a person fill the workbook without help."""

    @staticmethod
    def _table(sheet) -> list[list]:
        return [[c.value for c in row] for row in sheet.iter_rows(min_row=3)]

    async def test_every_column_and_relationship_type_is_explained(self, editor, sample):
        book = await _export(editor, blank=True)
        columns = {(r[0], r[1]): r[2:] for r in self._table(book.sheet("columns"))}
        app = book.sheet("card:Application")
        for heading in (c.value for c in app[2]):
            assert (app.title, heading.removesuffix(" *")) in columns
        assert columns[(app.title, "Name")][0] == "Always"
        assert columns[(app.title, "Card ID")] == ["Read only", None, None]
        required, how, allowed = columns[(app.title, "Architecture State")]
        assert (required, how) == ("Optional", "One value from the list.")
        assert allowed == "Current; Transition; Target"

        links = self._table(book.sheet("links"))
        offered = {r[0] for r in links}
        assert len(offered) == len(links) > 10
        for text, source, target, dated, _own in links:
            assert text.startswith(f"{source} | ") and f" | {target}" in text
            assert dated in ("Yes", "No")

    async def test_a_filled_row_with_every_offered_value_is_accepted(self, editor, sample):
        """What the workbook offers is what the import takes."""
        book = await _export(editor, blank=True, types=["Application"])
        app = book.sheet("card:Application")
        listed = {
            r[1]: r[4].split("; ")[0]
            for r in self._table(book.sheet("columns"))
            if r[0] == app.title and r[4]
        }
        row = book.add(app, name="Offered Values")
        for cell in app[2]:
            if (value := listed.get(cell.value.removesuffix(" *"))) is not None:
                app.cell(row, cell.column).value = value
        result = await book.send("preview")
        assert (result["created"], result["errors"]) == (1, 0), result["issues"]

    async def test_a_link_to_a_refused_card_names_its_row(self, editor, sample):
        before = await _counts(editor)
        book = await _export(editor)
        app = book.sheet("card:Application")
        bad = book.add(app, name="Broken Portal", architecture_state="Not a state")
        links = book.sheet("relationships")
        type_text = next(
            r[0] for r in self._table(book.sheet("links")) if r[1:3] == ["Application", "Server"]
        )
        first = book.add(links, type=type_text, source="Broken Portal", target="Whatever")
        other = book.add(links, type=type_text, source="Nobody Knows", target="Whatever")
        result = await book.send("preview")
        issues = {(i["sheet"], i["row"]): i for i in result["issues"]}
        cell = issues[(app.title, bad)]
        assert cell["code"] == "option_unknown"
        assert cell["params"]["allowed"]["en"] == "Current; Transition; Target"
        dependent = issues[(links.title, first)]
        assert dependent["code"] == "card_row_failed"
        assert (dependent["params"]["sheet"], dependent["params"]["other"]) == (app.title, bad)
        assert issues[(links.title, other)]["code"] == "reference_missing"
        assert await _counts(editor) == before

    async def test_swapped_ends_are_named_as_such(self, editor, sample):
        book = await _export(editor)
        links = book.sheet("relationships")
        rows = self._table(links)
        keys = [c.value for c in links[1]]
        at = {k: keys.index(k) for k in ("type", "source", "target")}
        kinds = {r[0]: r[1:3] for r in self._table(book.sheet("links"))}
        row = next(r for r in rows if kinds[r[at["type"]]][0] != kinds[r[at["type"]]][1])
        number = book.add(
            links, type=row[at["type"]], source=row[at["target"]], target=row[at["source"]]
        )
        result = await book.send("preview")
        assert [(i["row"], i["code"]) for i in result["issues"]] == [
            (number, "relationship_reversed")
        ]


class TestRefusals:
    async def test_every_rule_refuses_the_whole_file(self, editor, sample):
        before = await _counts(editor)
        book = await _export(editor)
        sheet, row = book.cards("Licensing Platform")
        book.fill(sheet, row, {"attributes.criticality": "Not an option"})
        book.add(sheet, name="Integration Hub")
        result = await book.send("preview")
        assert {"card_exists"} <= _codes(result)
        assert result["errors"] == 2
        answer = await book.send("import", digest=result["digest"])
        assert answer["applied"] is False
        assert await _counts(editor) == before

    async def test_an_arabic_copy_column_of_an_older_file_is_named(self, editor, sample):
        """GD-50: one name in any language; the text must not vanish unnoticed."""
        before = await _counts(editor)
        book = await _export(editor)
        sheet, row = book.cards("Integration Hub")
        assert not [c.value for c in sheet[1] if str(c.value).endswith(".ar")]
        column = sheet.max_column + 1
        sheet.cell(1, column).value = "name.ar"
        sheet.cell(row, column).value = "مركز التكامل"
        result = await book.send("preview")
        assert _codes(result) == {"column_retired"}
        assert (await book.send("import", digest=result["digest"]))["applied"] is False
        assert await _counts(editor) == before

    async def test_an_arabic_name_comes_back_as_written(self, editor, sample):
        book = await _export(editor, lang="ar")
        book.set("Integration Hub", name="مركز التكامل Hub")
        data = book.bytes()  # one file for both: the digest covers its bytes
        result = await book.send("preview", data=data)
        assert result["errors"] == 0, result["issues"]
        done = await book.send("import", data=data, digest=result["digest"])
        assert done["applied"] is True
        for lang in ("en", "ar"):
            assert (await _export(editor, lang=lang)).cards("مركز التكامل Hub")

    async def test_files_that_are_not_a_workbook(self, editor, sample):
        book = await _export(editor)
        for data in (b"", b"PK\x03\x04 broken", b"plain text"):
            answer = await book.send("preview", 422, data=data)
            assert answer["detail"]["code"]
        other = load_workbook(io.BytesIO(book.data))
        for sheet in list(other.worksheets)[1:]:
            other.remove(sheet)
        out = io.BytesIO()
        other.active.delete_rows(1, 50)
        other.save(out)
        answer = await book.send("preview", 422, data=out.getvalue())
        assert answer["detail"]["code"] == "not_govorg"

    async def test_permissions(self, editor, sample):
        await _export(editor, "outsider", status=403)
        book = await _export(editor)
        book.who = "reader"
        book.set("Integration Hub", description="Not mine to change")
        assert "edit_not_allowed" in _codes(await book.send("preview"))
        semantics.use_profile(semantics.GOVORG)

    async def test_hidden_types_are_not_in_the_file(self, editor, sample):
        await editor.role("reader", EDITOR)
        await _hide(editor, "Server", "Application")
        book = await _export(editor, "reader")
        text = " ".join(
            str(cell)
            for s in book.book.worksheets
            for r in s.iter_rows(values_only=True)
            for cell in r
            if cell
        )
        assert "srv-lic-app-01" not in text and "Licensing Platform" not in text
        full = await _export(editor)
        full.who = "reader"
        assert "type_unavailable" in _codes(await full.send("preview"))


class TestAmounts:
    async def test_no_cost_access_no_amount_and_no_guess(self, editor, sample):
        await editor.role("reader", {**EDITOR, "costs.view": False})
        book = await _export(editor, "reader")
        sheet, row = book.cards("Licensing Platform")
        assert "attributes.annualOperatingCost" not in [c.value for c in sheet[1]]
        untouched = await book.send("preview")
        assert (untouched["updated"], untouched["errors"]) == (0, 0)

        # Someone else's file: the right amount is refused like a wrong one, so
        # a guess is never confirmed.
        full = await _export(editor)
        full.who = "reader"
        sheet, row = full.cards("Licensing Platform")
        column = [c.value for c in sheet[1]].index("attributes.annualOperatingCost") + 1
        for guess in (850000, 1):
            sheet.cell(row, column).value = guess
            result = await full.send("preview")
            assert "cost_not_allowed" in _codes(result)
            assert "850000" not in str(result)
