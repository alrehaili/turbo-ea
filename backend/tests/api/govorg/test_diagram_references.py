"""What a shape of a process flow stands for: an Activity on a task, a Role on a
pool or lane. The reference is kept through draft, approval and publication, is
refused where it makes no sense, and never becomes a relationship."""

from __future__ import annotations

import pytest
from sqlalchemy import func, select, text

from app.models.relation import Relation
from app.services.permission_service import PermissionService

XML = """<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d" targetNamespace="t">
  <collaboration id="c"><participant id="pool" name="Licensing" processRef="p"/></collaboration>
  <process id="p">
    <laneSet id="ls"><lane id="lane" name="Officer">
      <flowNodeRef>start</flowNodeRef><flowNodeRef>task</flowNodeRef>
      <flowNodeRef>call</flowNodeRef><flowNodeRef>end</flowNodeRef>
    </lane></laneSet>
    <startEvent id="start" name="Start"/>
    <userTask id="task" name="Check the request"/>
    <callActivity id="call" name="Pay"/>
    <endEvent id="end" name="End"/>
    <sequenceFlow id="f1" sourceRef="start" targetRef="task"/>
    <sequenceFlow id="f2" sourceRef="task" targetRef="call"/>
    <sequenceFlow id="f3" sourceRef="call" targetRef="end"/>
  </process>
</definitions>"""

CONTAINS_ACTIVITY = 78


class Flow:
    """One process and the draft of its flow."""

    def __init__(self, ws, process, activity, role):
        self.ws, self.process, self.activity, self.role = ws, process, activity, role
        self.base = f"/bpm/processes/{process.id}"
        self.version = ""

    async def draft(self, based_on: str | None = None) -> str:
        body = {"bpmn_xml": XML, "based_on_id": based_on}
        made = await self.ws.call("admin", "POST", f"{self.base}/flow/drafts", body, status=201)
        self.version = made["id"]
        return self.version

    async def put(self, shape: str, body: dict, status: int = 200, who: str = "admin"):
        path = f"{self.base}/flow/versions/{self.version}/draft-elements/{shape}"
        return await self.ws.call(who, "PUT", path, body, status)

    async def draft_rows(self, who: str = "admin") -> dict[str, dict]:
        rows = await self.ws.get(who, f"{self.base}/flow/versions/{self.version}/draft-elements")
        return {row["bpmn_element_id"]: row for row in rows}

    async def publish(self) -> dict:
        path = f"{self.base}/flow/versions/{self.version}"
        await self.ws.call("admin", "POST", f"{path}/submit")
        return await self.ws.call("admin", "POST", f"{path}/approve")

    async def rows(self, who: str = "admin") -> dict[str, dict]:
        found = await self.ws.get(who, f"{self.base}/elements")
        return {row["bpmn_element_id"]: row for row in found}

    async def relations(self) -> int:
        found = await self.ws.db.execute(select(func.count()).select_from(Relation))
        return found.scalar_one()


@pytest.fixture
async def flow(ws) -> Flow:
    made = Flow(
        ws,
        await ws.card("BusinessProcess", "Issue a licence"),
        await ws.card("Activity", "Check the request"),
        await ws.card("Role", "Licensing officer"),
    )
    await made.draft()
    return made


async def test_references_survive_publication_and_the_next_draft(ws, flow):
    before = await flow.relations()
    await flow.put("task", {"activity_id": str(flow.activity.id)})
    await flow.put("lane", {"role_id": str(flow.role.id)})
    await flow.put("pool", {"role_id": str(flow.role.id)})

    # Closed and opened again: the draft still says so.
    rows = await flow.draft_rows()
    assert rows["task"]["activity_name"] == "Check the request"
    assert rows["lane"]["role_id"] == str(flow.role.id)
    assert rows["task"]["role_id"] is None

    await flow.publish()
    rows = await flow.rows()
    assert rows["task"]["activity_id"] == str(flow.activity.id)
    assert rows["task"]["activity_name"] == "Check the request"
    assert rows["lane"]["role_name"] == rows["pool"]["role_name"] == "Licensing officer"

    # The next draft starts from what is published.
    await flow.draft(based_on=flow.version)
    rows = await flow.draft_rows()
    assert rows["task"]["activity_id"] == str(flow.activity.id)
    assert rows["lane"]["role_id"] == str(flow.role.id)
    # No relationship was recorded on the way, and no card made.
    assert await flow.relations() == before
    found = await ws.get("admin", "/cards?type=Activity")
    assert found["total"] == 1


async def test_a_reference_can_be_cleared(flow):
    await flow.put("task", {"activity_id": str(flow.activity.id)})
    await flow.put("task", {"activity_id": ""})
    assert (await flow.draft_rows())["task"]["activity_id"] is None


@pytest.mark.parametrize(
    ("shape", "key"),
    [
        ("lane", "activity_id"),
        ("call", "activity_id"),
        ("start", "activity_id"),
        ("task", "role_id"),
    ],
)
async def test_only_the_right_shape_takes_a_reference(flow, shape, key):
    card = flow.activity if key == "activity_id" else flow.role
    await flow.put(shape, {key: str(card.id)}, status=400)
    await flow.publish()
    row = (await flow.rows())[shape]
    await flow.ws.call(
        "admin", "PUT", f"{flow.base}/elements/{row['id']}", {key: str(card.id)}, 400
    )


async def test_the_card_has_to_be_of_the_right_type(flow):
    await flow.put("task", {"activity_id": str(flow.role.id)}, status=400)
    await flow.put("lane", {"role_id": str(flow.activity.id)}, status=400)
    await flow.put("task", {"activity_id": "not-an-id"}, status=400)


async def test_an_activity_of_another_process_is_refused(ws, flow):
    other = await ws.card("BusinessProcess", "Renew a licence")
    await ws.link(other, CONTAINS_ACTIVITY, flow.activity)
    await flow.put("task", {"activity_id": str(flow.activity.id)}, status=400)
    # The process that contains it may name it.
    own = await ws.card("Activity", "Decide")
    await ws.link(flow.process, CONTAINS_ACTIVITY, own)
    await flow.put("task", {"activity_id": str(own.id)})


async def test_an_activity_moved_before_approval_is_dropped(ws, flow):
    await flow.put("task", {"activity_id": str(flow.activity.id)})
    other = await ws.card("BusinessProcess", "Renew a licence")
    await ws.link(other, CONTAINS_ACTIVITY, flow.activity)
    await flow.publish()
    assert (await flow.rows())["task"]["activity_id"] is None


async def test_the_published_element_takes_and_clears_a_reference(flow):
    await flow.publish()
    rows = await flow.rows()
    for shape, key, card in (
        ("task", "activity_id", flow.activity),
        ("lane", "role_id", flow.role),
    ):
        path = f"{flow.base}/elements/{rows[shape]['id']}"
        await flow.ws.call("admin", "PUT", path, {key: str(card.id)})
        assert (await flow.rows())[shape][key] == str(card.id)
        # Another change of the row leaves it alone.
        await flow.ws.call("admin", "PUT", path, {"organization_ids": []})
        assert (await flow.rows())[shape][key] == str(card.id)
        await flow.ws.call("admin", "PUT", path, {key: ""})
        assert (await flow.rows())[shape][key] is None


async def test_who_may_set_one_and_who_may_read_its_name(ws, flow):
    await flow.put("task", {"activity_id": str(flow.activity.id)}, status=403, who="reader")
    await flow.put("task", {"activity_id": str(flow.activity.id)})
    await flow.publish()
    row = (await flow.rows())["task"]
    path = f"{flow.base}/elements/{row['id']}"
    await ws.call("reader", "PUT", path, {"activity_id": ""}, 403)

    await ws.role("reader", {"inventory.view": True, "bpm.view": True})
    assert (await flow.rows("reader"))["task"]["activity_name"] == "Check the request"
    await ws.db.execute(
        text(
            "UPDATE card_types SET role_permissions = "
            "'{\"reader\": {\"inventory.view\": false}}'::jsonb WHERE key = 'Activity'"
        )
    )
    PermissionService.invalidate_type_permission_cache()
    hidden = (await flow.rows("reader"))["task"]
    assert (hidden["activity_id"], hidden["activity_name"]) == (None, None)


async def test_the_process_map_lists_activities_and_roles(ws, flow):
    await ws.link(flow.process, CONTAINS_ACTIVITY, flow.activity)
    await ws.link(flow.role, 75, flow.process)
    item = (await ws.get("admin", "/reports/bpm/process-map"))["items"][0]
    assert item["activities"] == [{"id": str(flow.activity.id), "name": "Check the request"}]
    assert item["roles"] == [{"id": str(flow.role.id), "name": "Licensing officer"}]


async def test_a_reference_of_the_diagram_is_not_a_relationship_on_the_map(ws, flow):
    await flow.put("task", {"activity_id": str(flow.activity.id)})
    await flow.publish()
    item = (await ws.get("admin", "/reports/bpm/process-map"))["items"][0]
    assert item["activities"] == item["roles"] == []
