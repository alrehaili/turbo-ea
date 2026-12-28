"""Integration tests for the /tech-standards endpoints.

Technology Standards catalogue + exception register (clean separate catalogue).

[FORK FEATURE]
"""

from __future__ import annotations

import uuid

import pytest

from app.core.permissions import MEMBER_PERMISSIONS, VIEWER_PERMISSIONS
from app.models.risk import Risk
from app.models.risk_governance_link import RiskGovernanceLink
from tests.conftest import (
    auth_headers,
    create_card,
    create_card_type,
    create_role,
    create_user,
)


@pytest.fixture
async def std_env(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="member", label="Member", permissions=MEMBER_PERMISSIONS)
    # A role that can manage standards but NOT approve exceptions.
    await create_role(
        db,
        key="author",
        label="Author",
        permissions={
            "tech_standards.view": True,
            "tech_standards.manage": True,
            "tech_standards.approve_exception": False,
        },
    )
    await create_role(db, key="viewer", label="Viewer", permissions=VIEWER_PERMISSIONS)
    await create_card_type(db, key="Application", label="Application")
    admin = await create_user(db, email="admin@test.com", role="admin")
    author = await create_user(db, email="author@test.com", role="author")
    viewer = await create_user(db, email="viewer@test.com", role="viewer")
    app = await create_card(db, card_type="Application", name="Legacy DB", user_id=admin.id)
    await db.flush()
    return {"admin": admin, "author": author, "viewer": viewer, "app": app}


async def _mk_standard(client, user, **kwargs):
    payload = {"name": "PostgreSQL", "category": "data", "status": "preferred", **kwargs}
    return await client.post("/api/v1/tech-standards", json=payload, headers=auth_headers(user))


class TestStandardCrud:
    async def test_create_list_get(self, client, db, std_env):
        admin = std_env["admin"]
        resp = await _mk_standard(client, admin)
        assert resp.status_code == 201
        sid = resp.json()["id"]

        resp = await client.get("/api/v1/tech-standards", headers=auth_headers(admin))
        assert resp.status_code == 200
        assert any(s["id"] == sid for s in resp.json())

        resp = await client.get(f"/api/v1/tech-standards/{sid}", headers=auth_headers(admin))
        assert resp.status_code == 200
        assert resp.json()["status"] == "preferred"
        assert resp.json()["exceptions"] == []

    async def test_invalid_status_rejected(self, client, db, std_env):
        resp = await _mk_standard(client, std_env["admin"], status="banned")
        assert resp.status_code == 400

    async def test_invalid_category_rejected(self, client, db, std_env):
        resp = await _mk_standard(client, std_env["admin"], category="bogus")
        assert resp.status_code == 400

    async def test_viewer_cannot_create(self, client, db, std_env):
        resp = await _mk_standard(client, std_env["viewer"])
        assert resp.status_code == 403

    async def test_nora_trm_fields_roundtrip(self, client, db, std_env):
        """NORA TRM metadata (WP1.3): body, mandate, review date, spec URL,
        TRM code and the TechCategory card link survive create → get → patch."""
        admin = std_env["admin"]
        await create_card_type(db, key="TechCategory", label="Tech Category")
        cat = await create_card(db, card_type="TechCategory", name="Databases")
        await db.flush()

        resp = await _mk_standard(
            client,
            admin,
            standard_body="NCA",
            mandate="mandatory",
            review_date="2027-01-01",
            spec_url="https://nca.gov.sa/tls-standard",
            trm_code="TRM-4.2",
            tech_category_id=str(cat.id),
        )
        assert resp.status_code == 201
        body = resp.json()
        assert body["standard_body"] == "NCA"
        assert body["mandate"] == "mandatory"
        assert body["review_date"] == "2027-01-01"
        assert body["trm_code"] == "TRM-4.2"

        # The detail + list endpoints resolve the TechCategory card brief.
        sid = body["id"]
        resp = await client.get(f"/api/v1/tech-standards/{sid}", headers=auth_headers(admin))
        assert resp.json()["tech_category"] == {
            "id": str(cat.id),
            "name": "Databases",
            "type": "TechCategory",
        }
        resp = await client.get("/api/v1/tech-standards", headers=auth_headers(admin))
        row = next(s for s in resp.json() if s["id"] == sid)
        assert row["tech_category"]["name"] == "Databases"

        # Patch: clear the category link, downgrade the mandate.
        resp = await client.patch(
            f"/api/v1/tech-standards/{sid}",
            json={"tech_category_id": None, "mandate": "optional"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["tech_category"] is None
        assert resp.json()["mandate"] == "optional"

    async def test_invalid_mandate_rejected(self, client, db, std_env):
        resp = await _mk_standard(client, std_env["admin"], mandate="forced")
        assert resp.status_code == 400

    async def test_radar_matrix(self, client, db, std_env):
        admin = std_env["admin"]
        await _mk_standard(client, admin, name="PostgreSQL", category="data", status="preferred")
        await _mk_standard(client, admin, name="Oracle", category="data", status="sunset")
        resp = await client.get("/api/v1/tech-standards/radar", headers=auth_headers(admin))
        assert resp.status_code == 200
        data = resp.json()
        assert data["summary"]["total"] == 2
        assert data["summary"]["by_status"]["preferred"] == 1
        assert data["summary"]["by_status"]["sunset"] == 1
        # Both land in the data category, in their respective status rings.
        names = {s["name"] for s in data["matrix"]["data"]["sunset"]}
        assert "Oracle" in names


class TestExceptions:
    async def test_exception_request_and_approval_flow(self, client, db, std_env):
        admin = std_env["admin"]
        author = std_env["author"]
        sid = (await _mk_standard(client, admin, status="prohibited")).json()["id"]

        # Author (manage) can raise an exception request.
        resp = await client.post(
            f"/api/v1/tech-standards/{sid}/exceptions",
            json={
                "card_id": str(std_env["app"].id),
                "justification": "Legacy migration in flight",
                "compensating_controls": "Network isolation",
                "expiry_date": "2027-01-01",
            },
            headers=auth_headers(author),
        )
        assert resp.status_code == 201
        exc = resp.json()
        assert exc["status"] == "requested"
        assert exc["card"]["name"] == "Legacy DB"
        eid = exc["id"]

        # Author CANNOT approve (no approve_exception permission).
        resp = await client.post(
            f"/api/v1/tech-standards/exceptions/{eid}/decision?action=approve",
            headers=auth_headers(author),
        )
        assert resp.status_code == 403

        # Admin can approve.
        resp = await client.post(
            f"/api/v1/tech-standards/exceptions/{eid}/decision?action=approve",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["status"] == "approved"
        assert resp.json()["approver_id"] is not None

        # Listed under the standard.
        resp = await client.get(f"/api/v1/tech-standards/{sid}", headers=auth_headers(admin))
        assert len(resp.json()["exceptions"]) == 1

    async def test_expired_exception_surfaces_as_expired(self, client, db, std_env):
        admin = std_env["admin"]
        sid = (await _mk_standard(client, admin)).json()["id"]
        # The author requests it: a requester may not approve their own (FR-03).
        eid = (
            await client.post(
                f"/api/v1/tech-standards/{sid}/exceptions",
                json={"expiry_date": "2000-01-01"},
                headers=auth_headers(std_env["author"]),
            )
        ).json()["id"]
        resp = await client.post(
            f"/api/v1/tech-standards/exceptions/{eid}/decision?action=approve",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        resp = await client.get("/api/v1/tech-standards/exceptions", headers=auth_headers(admin))
        match = next(e for e in resp.json() if e["id"] == eid)
        # Approved but past expiry -> reported as expired.
        assert match["status"] == "expired"

    async def test_the_register_names_the_highest_open_linked_risk(self, client, db, std_env):
        admin, author = std_env["admin"], std_env["author"]
        sid = (await _mk_standard(client, admin)).json()["id"]
        ids = []
        for _ in range(3):
            made = await client.post(
                f"/api/v1/tech-standards/{sid}/exceptions",
                json={"justification": "x"},
                headers=auth_headers(author),
            )
            ids.append(made.json()["id"])
        # The residual level wins over the initial one, and a closed risk is over.
        for ref, target, initial, residual, status in (
            ("R-900011", ids[0], "critical", "low", "identified"),
            ("R-900012", ids[0], "high", None, "identified"),
            ("R-900013", ids[1], "critical", None, "closed"),
        ):
            risk = Risk(
                reference=ref,
                title=ref,
                initial_level=initial,
                residual_level=residual,
                status=status,
            )
            db.add(risk)
            await db.flush()
            db.add(
                RiskGovernanceLink(
                    risk_id=risk.id, instrument="exception", record_id=uuid.UUID(target)
                )
            )
        await db.flush()

        async def levels(user):
            resp = await client.get("/api/v1/tech-standards/exceptions", headers=auth_headers(user))
            rows = {e["id"]: (e["risk_level"], e["risks_withheld"]) for e in resp.json()}
            return [rows[i] for i in ids]

        # Without a linked risk nothing is recorded; without the right, nothing is said.
        assert await levels(admin) == [("high", False), (None, False), (None, False)]
        assert await levels(author) == [(None, True)] * 3

    async def test_delete_standard_cascades_exceptions(self, client, db, std_env):
        admin = std_env["admin"]
        sid = (await _mk_standard(client, admin)).json()["id"]
        await client.post(
            f"/api/v1/tech-standards/{sid}/exceptions",
            json={"justification": "x"},
            headers=auth_headers(admin),
        )
        resp = await client.delete(f"/api/v1/tech-standards/{sid}", headers=auth_headers(admin))
        assert resp.status_code == 204
        resp = await client.get("/api/v1/tech-standards/exceptions", headers=auth_headers(admin))
        assert all(e["standard_id"] != sid for e in resp.json())


class TestComplianceScanAssessment:
    """Assessment F11: the Compliance tab tells an assessed zero from no assessment."""

    async def test_unassessed_scan_says_why(self, client, db, std_env):
        await _mk_standard(client, std_env["admin"])  # no category → governs nothing
        resp = await client.get(
            "/api/v1/tech-standards/compliance-scan", headers=auth_headers(std_env["author"])
        )
        assert resp.status_code == 200
        body = resp.json()
        # Existing consumers keep their fields unchanged; the block is additive.
        assert set(body) == {"summary", "violations", "assessment"}
        assert body["summary"]["violations"] == 0
        assert body["assessment"] == {
            "status": "unavailable",
            "reason": {"code": "no_governed_category"},
        }

    async def test_without_view_permission_is_refused(self, client, db, std_env):
        await create_role(db, key="nostd", label="No standards", permissions={})
        outsider = await create_user(db, email="nostd@test.com", role="nostd")
        resp = await client.get(
            "/api/v1/tech-standards/compliance-scan", headers=auth_headers(outsider)
        )
        assert resp.status_code == 403
