"""Load the operational UAT data set into an empty GovOrg workspace.

It creates the base cards of `operational_cards.json` and the scenarios of
`operational_scenarios.py` through the public API, each step as the person who
would do it: the architect creates and submits, the chief architect reviews,
the committee approves, the owner confirms, Finance confirms benefits. The
product's own rules therefore apply; nothing is written to the database.

Every record is invented. Use it for acceptance testing only, never as evidence.

    GOVORG_TEST_URL=http://127.0.0.1:8011 GOVORG_TEST_EMAIL=… GOVORG_TEST_PASSWORD=… \
        python scripts/govorg/operational_data.py

It runs only against this computer and only on a workspace without cards. A new
database gets its administrator from ``TURBO_EA_BOOTSTRAP_ADMIN_EMAIL`` and
``TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD`` at the first start of the backend; sign in here
as that administrator. The sign-ins of the other people are written to
`govorg-uat-logins.local` (ignored by git). The names in the base cards come from
``GOVORG_ORG``, ``GOVORG_ORG_FULL``, ``GOVORG_SECTOR``, ``GOVORG_SECTOR_AR`` and
``GOVORG_RESERVE``; without them neutral names are used.
"""

from __future__ import annotations

import json
import os
import secrets
import sys
from collections import Counter, defaultdict
from datetime import date, timedelta
from pathlib import Path
from urllib.parse import urlparse

import httpx
import operational_scenarios as s

HERE = Path(__file__).resolve().parent
LOGINS = HERE.parents[1] / "govorg-uat-logins.local"
TODAY = date.today()


def day(offset: int) -> str:
    return (TODAY + timedelta(days=offset)).isoformat()


def names() -> dict[str, str]:
    sector = os.environ.get("GOVORG_SECTOR", "public assets")
    reserve = os.environ.get("GOVORG_RESERVE", "asset reserve")
    return {
        "{org}": os.environ.get("GOVORG_ORG", "Example Authority"),
        "{org_full}": os.environ.get("GOVORG_ORG_FULL", "Example Government Authority"),
        "{sector}": sector,
        "{Sector}": sector.title(),
        "{sector_ar}": os.environ.get("GOVORG_SECTOR_AR", "الأصول العامة"),
        "{reserve}": reserve,
        "{Reserve}": reserve.title(),
    }


class Loader:
    def __init__(self, base: str) -> None:
        self.base = f"{base}/api/v1"
        self.clients: dict[str, httpx.Client] = {}
        self.users: dict[str, str] = {}
        self.ids: dict[str, str] = {}
        self.kinds: dict[str, str] = {}
        self.records: dict[str, str] = {}
        self.docs: dict[str, tuple[str, str]] = {}
        self.failed: list[str] = []
        self.done: Counter[str] = Counter()

    def sign_in(self, who: str, email: str, password: str) -> httpx.Response:
        client = httpx.Client(base_url=self.base, timeout=120)
        self.clients[who] = client
        return client.post("/auth/login", json={"email": email, "password": password})

    def call(self, who: str, method: str, path: str, body: object = None, **kw) -> dict:
        """One request as one person. A refusal is reported and loading goes on."""
        answer = self.clients[who].request(method, path, json=body, **kw)
        if answer.status_code >= 400:
            self.failed.append(f"{who} {method} {path}: {answer.status_code} {answer.text[:260]}")
            return {}
        self.done[f"{method} {path.split('?')[0].split('/')[1]}"] += 1
        if not answer.content:
            return {}
        found = answer.json()
        return found if isinstance(found, dict) else {"items": found}

    def post(self, who: str, path: str, body: object = None, **kw) -> dict:
        return self.call(who, "POST", path, body, **kw)

    # ── The workspace ────────────────────────────────────────────────────

    def workspace(self) -> None:
        for path, body in {
            "/settings/governance": {
                "enabled": True,
                "chain": ["chief_architect", "ea_governance_committee"],
                "sod_enabled": True,
                "require_rejection_comment": True,
                "promotion_requires_approval": True,
            },
            "/settings/ppm-enabled": {"enabled": True},
            "/settings/bpm-enabled": {"enabled": True},
            "/settings/grc-enabled": {"enabled": True},
            "/settings/currency": {"currency": "SAR"},
            "/settings/initiative-report-staleness": {"days": 45},
        }.items():
            self.call("admin", "PATCH", path, body)
        roles = {r["key"]: r for r in self.call("admin", "GET", "/roles").get("items", [])}
        for key, extra in s.ROLE_ADDITIONS.items():
            permissions = {**roles[key]["permissions"], **dict.fromkeys(extra, True)}
            self.call("admin", "PATCH", f"/roles/{key}", {"permissions": permissions})
        for key, (label, granted) in s.NEW_ROLES.items():
            body = {"key": key, "label": label, "description": s.SYNTHETIC, "color": "#546e7a"}
            self.post("admin", "/roles", {**body, "permissions": dict.fromkeys(granted, True)})

    def people(self) -> None:
        lines = ["Sign-ins of the synthetic people of the operational UAT data set.", ""]
        for key, (name, role, does) in s.PEOPLE.items():
            email = f"uat.{key}@example.com"
            password = f"Uat-{secrets.token_urlsafe(12)}7a"
            body = {"email": email, "display_name": name, "password": password, "role": role}
            found = self.post("admin", "/users", {**body, "send_email": False})
            if found:
                self.users[key] = found["id"]
                self.sign_in(key, email, password).raise_for_status()
            lines += [
                f"{name} ({role}): {does}",
                f"  e-mail:   {email}",
                f"  password: {password}",
                "",
            ]
        LOGINS.write_text("\n".join(lines), encoding="utf-8")

    # ── The repository ───────────────────────────────────────────────────

    def card(self, key: str, body: dict) -> None:
        found = self.post("architect", "/cards", {**body, "strict_attributes": True})
        if found:
            self.ids[key], self.kinds[key] = found["id"], body["type"]

    def cards(self) -> None:
        text = (HERE / "operational_cards.json").read_text(encoding="utf-8")
        for mark, value in names().items():
            text = text.replace(mark, json.dumps(value, ensure_ascii=False)[1:-1])
        base = json.loads(text)
        for row in base["cards"]:
            body = {k: v for k, v in row.items() if k not in ("key", "parent", "successor")}
            if row.get("parent"):
                body["parent_id"] = self.ids[row["parent"]]
            if row["key"] == "KPI-3":
                dates = {"baselineDate": -365, "lastMeasuredDate": -30, "targetValueDate": 365}
                body["attributes"] |= {k: day(v) for k, v in dates.items()}
                body["attributes"]["actualValue"] = s.KPI_STEPS["KPI-3"][1]
            self.card(row["key"], body)
        for key, kind, name, arabic, attributes, _ in s.CARDS:
            dated = {
                k: day(v) if k.endswith("Date") and isinstance(v, int) else v
                for k, v in attributes.items()
            }
            body = {
                "type": kind,
                "name": name,
                "description": f"{name.removeprefix('[UAT] ')}. {s.SYNTHETIC}",
                "attributes": dated,
                "translations": {"ar": {"name": arabic}},
            }
            if kind == "KPI":
                dated |= {"baselineDate": day(-365), "targetValueDate": day(365)}
                if (value := s.KPI_STEPS[key][1]) is not None:
                    dated |= {"actualValue": value, "lastMeasuredDate": day(-30)}
            if kind == "BusinessProcess" and "processMaturity" in dated:
                dated["maturityAssessmentDate"] = day(-30)
            if kind == "Application":
                dated |= {"assessmentDate": day(-40), "assessmentJustification": s.SYNTHETIC}
                if "annualOperatingCost" in dated:
                    dated["costBasis"] = "estimated"
                planned = key in s.TARGET and s.TARGET[key] == "target"
                body["lifecycle"] = {"plan": day(-60)} if planned else {"active": day(-900)}
            if key in s.TARGET:
                body["architecture_state"] = s.TARGET[key]
            self.card(key, body)
        for row in base["relations"]:
            self.link(row["type"], row["source"], row["target"], row.get("attributes"))
        owns = {
            t["target_type_key"]: t["key"]
            for t in self.call("admin", "GET", "/metamodel/relation-types").get("items", [])
            if t["source_type_key"] == "OrganizationalUnit" and t["label"] == "Owns"
        }
        owns["Application"] = "govorgRel159"
        for key, kind, *_, unit in s.CARDS:
            self.link(owns[kind], unit, key, None)
            if kind == "Application":
                self.link("govorgRel160", s.OU_DT, key, None)
        for link in s.LINKS:
            self.link(*link)
        for who, cards in (("owner", s.OWNED), ("manager", s.MANAGED)):
            for key in cards:
                body = {"user_id": self.users[who], "role": "responsible"}
                self.post("architect", f"/cards/{self.ids[key]}/stakeholders", body)

    def link(self, kind: str, source: str, target: str, attributes: dict | None) -> None:
        body = {"type": kind, "source_id": self.ids[source], "target_id": self.ids[target]}
        if attributes:
            body["attributes"] = attributes
        self.post("architect", "/relations", body)

    def evidence(self) -> None:
        for key, card, name, text in s.EVIDENCE:
            found = self.post(
                "architect",
                f"/cards/{self.ids[card]}/file-attachments",
                files={"file": (name, text.encode(), "text/plain")},
                data={"category": ""},
            )
            if found:
                self.docs[key] = ("attachment", found["id"])
        body = {"name": "UAT synthetic service statistics", "type": "link"}
        body["url"] = "https://example.invalid/uat/service-statistics"
        self.post("architect", f"/cards/{self.ids['svc_permit']}/documents", body)

    # ── Approval of cards ────────────────────────────────────────────────

    def approval(self, who: str, action: str, keys: list[str], comment: str | None = None) -> None:
        body = {"card_ids": [self.ids[k] for k in keys], "action": action, "comment": comment}
        for row in self.post(who, "/cards/bulk-approval-action", body).get("results", []):
            if row["status"] != "success":
                key = next(k for k, i in self.ids.items() if i == row["card_id"])
                self.failed.append(f"{who} {action} {key}: {row['error']}")

    def approve_cards(self) -> None:
        """Submit, return, correct and approve. Incomplete cards stay drafts."""
        ready = []
        for key, card in self.ids.items():
            if key in s.DRAFTS:
                continue
            if self.call("architect", "GET", f"/cards/{card}/approval-readiness").get(
                "can_approve"
            ):
                ready.append(key)
            else:
                self.done["draft, incomplete"] += 1
        self.approval("architect", "submit", ready)
        for key, reason in {**s.RETURNED, **{k: v[0] for k, v in s.CORRECTED.items()}}.items():
            self.approval("reviewer", "reject", [key], reason)
        for key, (_, attributes) in s.CORRECTED.items():
            card = self.call("architect", "GET", f"/cards/{self.ids[key]}")
            merged = {**card.get("attributes", {}), **attributes}
            self.call("architect", "PATCH", f"/cards/{self.ids[key]}", {"attributes": merged})
            self.approval("architect", "submit", [key])
        rest = [k for k in ready if k not in s.RETURNED and k not in s.AT_REVIEWER]
        self.approval("reviewer", "approve", rest)
        self.approval("committee", "approve", [k for k in rest if k not in s.AT_COMMITTEE])
        for key, text in s.CHANGED_AFTER.items():
            self.call("architect", "PATCH", f"/cards/{self.ids[key]}", {"description": text})
        for key in s.CONFIRMED:
            query = "?source_system=UAT&confidence=high"
            self.post("architect", f"/cards/{self.ids[key]}/confirm{query}")

    # ── Assessments ──────────────────────────────────────────────────────

    def capabilities(self) -> None:
        for key, (level, target, state, evidence) in s.CAPABILITIES.items():
            body = {
                "assessed_on": day(-20),
                "scope": "Whole capability",
                "current_level": level,
                "current_coverage": "partially_met" if level < target else "met",
                "evidence": evidence,
                "target_level": target,
                "target_criteria": f"Level {target} on the approved scale",
                "target_source": "Invented strategy document",
            }
            made = self.post("architect", f"/cards/{self.ids[key]}/capability-assessments", body)
            if not made:
                continue
            path = (
                f"/capability-assessments/{(made.get('assessments') or made['history'])[0]['id']}"
            )
            self.post("architect", f"{path}/submit")
            if state == "returned":
                note = "One meeting is not enough evidence. Add the sampled records."
                self.post("reviewer", f"{path}/review", {"decision": "return", "note": note})
            if state != "confirmed":
                continue
            self.post("reviewer", f"{path}/review", {"decision": "accept"})
            self.post("owner", f"{path}/confirm")
            self.post("committee", f"{path}/approve-target")
        for key, project in s.GAPS.items():
            body = {"card_id": self.ids[key], "basis": "maturity", "finding": s.SYNTHETIC}
            gap = self.post("architect", "/architecture-gaps", body)
            if gap and project:
                body = {"project_id": self.ids[project], "note": "Planned to close this gap"}
                self.call("architect", "PUT", f"/architecture-gaps/{gap['id']}/projects", body)

    def alignment(self) -> None:
        for key, (other, state, note) in s.ALIGNMENTS.items():
            items = []
            for criterion in s.ALIGNMENT:
                result = other.get(criterion, "compliant")
                said = None if result == "not_assessed" else f"Invented evidence: {criterion}."
                items.append({"criterion": criterion, "result": result, "evidence": said})
            body = {
                "kind": "project_alignment",
                "title": f"[UAT] Alignment of {key}",
                "scope": "Project scope at approval",
                "as_of": day(-10),
                "subject_card_id": self.ids[key],
                "items": items,
            }
            made = self.post("architect", "/architecture-assessments", body)
            if not made:
                continue
            self.decide_assessment(made["id"], state, note)

    def decide_assessment(self, made: str, state: str, note: str | None) -> None:
        path = f"/architecture-assessments/{made}"
        self.post("architect", f"{path}/submit")
        if state == "returned":
            self.post("reviewer", f"{path}/review", {"decision": "return", "note": note})
        elif state != "submitted":
            self.post("reviewer", f"{path}/review", {"decision": "accept"})
        if state in ("approved", "conditional", "rejected"):
            self.post("committee", f"{path}/decide", {"decision": state, "note": note})

    def kpis(self) -> None:
        start = self.call("admin", "GET", "/settings/fiscal-year-start").get("month") or 1
        year = TODAY.year + (1 if start > 1 and TODAY.month >= start else 0)
        quarter = ((TODAY.month - start) % 12) // 3 + 1
        for key, (ratified, value, verified) in s.KPI_STEPS.items():
            card = self.ids[key]
            if ratified:
                body = {"note": "Approved in the invented strategy review"}
                self.post("committee", f"/kpis/{card}/target-ratifications", body)
            if value is None:
                continue
            for period in (f"FY{year}-Q{quarter}", f"FY{year}"):
                body = {"period_key": period, "value": value, "evidence": "Invented report, UAT"}
                made = self.post("analyst", f"/kpis/{card}/measurements", body)
                if made and verified:
                    self.post("verifier", f"/kpis/measurements/{made['id']}/verify")

    # ── Governance ───────────────────────────────────────────────────────

    def rules(self) -> None:
        principles = []
        for n, (title, domain, text, why, means) in enumerate(s.PRINCIPLES):
            body = {"title": f"[UAT] {title}", "domain": domain, "description": text}
            body |= {"rationale": why, "implications": means, "sort_order": n}
            principles.append(self.post("admin", "/metamodel/principles", body).get("id"))
        for title, text, of in s.DESIGN_STANDARDS:
            body = {"title": f"[UAT] {title}", "description": text}
            body["principle_ids"] = [principles[i] for i in of if principles[i]]
            self.post("admin", "/metamodel/standards", body)
        for n, (key, name, status, category, mandate, scopes) in enumerate(s.STANDARDS):
            body = {"name": f"[UAT] {name}", "status": status, "category": category}
            body |= {"mandate": mandate, "description": s.SYNTHETIC, "sort_order": n}
            body |= {"review_date": day(200), "owner_id": self.users["reviewer"]}
            made = self.post("reviewer", "/tech-standards", body)
            self.records[key] = made.get("id", "")
            if scopes:
                rows = [{**r, "product_id": self.ids[r["product_id"]]} for r in scopes]
                path = f"/tech-standards/{self.records[key]}/scopes"
                self.call("reviewer", "PUT", path, {"scopes": rows})
        for key, standard, card, product, why, state in s.EXCEPTIONS:
            body = {
                "card_id": self.ids[card],
                "product_id": self.ids[product] if product else None,
                "justification": why,
                "compensating_controls": "Access limited to the internal network",
                "expiry_date": day(180),
            }
            path = f"/tech-standards/{self.records[standard]}/exceptions"
            made = self.post("architect", path, body)
            self.records[key] = made.get("id", "")
            if made and state != "requested":
                action = "approve" if state == "approved" else "reject"
                path = f"/tech-standards/exceptions/{made['id']}/decision?action={action}"
                self.post("committee", path)

    def decisions(self) -> None:
        for key, title, context, decision, after, cards, state in s.DECISIONS:
            body = {
                "title": f"[UAT] {title}",
                "context": f"{context} {s.SYNTHETIC}",
                "decision": decision,
                "consequences": after,
                "committee": "UAT Architecture Committee",
                "linked_card_ids": [self.ids[c] for c in cards],
            }
            made = self.post("architect", "/adr", body)
            self.records[key] = made.get("id", "")
            if not made or state == "draft":
                continue
            path = f"/adr/{made['id']}"
            if state in ("signed", "verified"):
                body = {"due_date": day(0 if state == "verified" else 120)}
                self.call("architect", "PUT", f"{path}/implementation/due-date", body)
            signers = [self.users["reviewer"], self.users["committee"]]
            self.post("architect", f"{path}/request-signatures", {"user_ids": signers})
            if state == "changes_requested":
                note = {"comment": "Add the hosting assessment before asking for a signature."}
                self.post("reviewer", f"{path}/request-changes", note)
                continue
            self.post("reviewer", f"{path}/sign")
            if state == "in_review":
                continue
            self.post("committee", f"{path}/sign")
            body = {"description": "Carry out the decision", "due_date": day(20)}
            body["assigned_to"] = self.users["manager"]
            action = self.post("architect", f"{path}/actions", body)
            if state == "verified" and action:
                kind, ref = self.docs["ev_portal"]
                body = {"evidence": [{"kind": kind, "id": ref}], "note": "Portal in use"}
                made = action.get("id") or action["actions"][-1]["id"]
                self.post("manager", f"{path}/actions/{made}/complete", body)
                self.post("architect", f"{path}/implementation/submit", {"note": "Ready"})
                body = {"outcome": "verified", "note": "Acceptance record read"}
                body["attestation"] = {
                    "examined": "The synthetic acceptance record of the portal",
                    "demonstrates": "The portal is in use for the services named",
                    "confirmed": True,
                }
                self.post("reviewer", f"{path}/implementation/verify", body)
        for key, project, title, outcome in s.REVIEWS:
            body = {"title": f"[UAT] {title}", "subject_card_id": self.ids[project]}
            made = self.post("architect", "/arb", {**body, "summary": s.SYNTHETIC})
            self.records[key] = made.get("id", "")
            if outcome == "scheduled" or not made:
                continue
            body = {"status": outcome, "decision_notes": f"Invented {outcome} decision"}
            if outcome == "approved":
                body["implementation_due_date"] = day(75)
            if outcome == "deferred":
                body |= {"delay_attribution": "requester", "delay_reason": "Cost case is missing"}
            self.call("committee", "PATCH", f"/arb/{made['id']}", body)
        for project, needed in s.APPLICABILITY.items():
            body = {
                "decision": "required" if needed else "not_required",
                "criteria_reference": "Invented criterion 1: changes a core service or system",
                "justification": "Meets the criterion" if needed else "No system is changed yet",
            }
            self.post("reviewer", f"/cards/{self.ids[project]}/ea-applicability", body)

    def risks(self) -> None:
        for title, category, p, i, residual, due, status, cards, record in s.RISKS:
            body = {
                "title": title,
                "description": s.SYNTHETIC,
                "category": category,
                "initial_probability": p,
                "initial_impact": i,
                "owner_id": self.users["owner"],
                "target_resolution_date": day(due),
                "card_ids": [self.ids[c] for c in cards],
            }
            made = self.post("reviewer", "/risks", body)
            if not made:
                continue
            path = f"/risks/{made['id']}"
            task = {"title": "Carry out the mitigation", "due_date": day(max(due, 15))}
            task["owner_id"] = self.users["manager"]
            self.post("reviewer", f"{path}/mitigation-tasks", task)
            body = {"residual_probability": residual[0], "residual_impact": residual[1]}
            self.call("reviewer", "PATCH", path, body)
            steps = [
                "analysed",
                "mitigation_planned",
                "in_progress",
                "mitigated",
                "monitoring",
                "closed",
            ]
            for step in steps[: steps.index(status) + 1]:
                self.call("reviewer", "PATCH", path, {"status": step})
            if record:
                body = {"instrument": record[0], "record_id": self.records[record[1]]}
                self.post("reviewer", f"{path}/governance-links", body)

    # ── Delivery and value ───────────────────────────────────────────────

    def delivery(self) -> None:
        for key, (schedule, cost, scope, summary, budget, spent) in s.REPORTS.items():
            path = f"/ppm/initiatives/{self.ids[key]}"
            line = {"fiscal_year": TODAY.year, "category": "capex", "amount": budget}
            self.post("manager", f"{path}/budgets", {**line, "description": "Invented budget"})
            line = {"description": "Invented delivery cost", "category": "capex"}
            line |= {"planned": budget, "actual": spent, "date": day(-5)}
            self.post("manager", f"{path}/costs", line)
            for title, status, due in s.TASKS.get(key, []):
                body = {"title": title, "status": status, "due_date": day(due)}
                body["assignee_id"] = self.users["manager"]
                self.post("manager", f"{path}/tasks", body)
            body = {"report_date": day(-3), "summary": f"{summary} {s.SYNTHETIC}"}
            body |= {"schedule_health": schedule, "cost_health": cost, "scope_health": scope}
            self.post("manager", f"{path}/reports", body)

    def benefits(self) -> None:
        year = TODAY.year
        body = {"name": "UAT programme", "mode": "multi", "restrict_to_types": ["Project"]}
        group = self.post("admin", "/tag-groups", body)
        tag = self.post("admin", f"/tag-groups/{group.get('id')}/tags", {"name": "ROI scope"})
        for key in s.ROI_SCOPE:
            self.post("admin", f"/cards/{self.ids[key]}/tags", [tag.get("id")])
        for title, kind, measure, planned, projects, state, actual in s.BENEFITS:
            body = {
                "title": title,
                "description": s.SYNTHETIC,
                "benefit_type": kind,
                "measurement": measure,
                "owner_id": self.users["owner"],
                "decision_kind": "adr" if title in s.BENEFIT_DECISIONS else None,
                "decision_id": self.records.get(s.BENEFIT_DECISIONS.get(title, "")),
                "expected_fiscal_year": year,
                "initiatives": [
                    {"card_id": self.ids[p], "classification": c} for p, c in projects.items()
                ],
            }
            if measure == "financial":
                body |= {"currency": "SAR", "recurrence": "annual", "planned_amount": planned}
                body |= {"method_note": "Invented comparison of yearly cost"}
                body |= {"baseline_amount": planned * 3, "counterfactual_amount": planned}
                body |= {"counterfactual_note": "Licences would have been renewed"}
            if measure == "kpi":
                body["kpi_card_id"] = self.ids["kpi_digital"]
            made = self.post("owner", "/benefits", body)
            if not made or state == "planned":
                continue
            path = f"/benefits/{made['id']}"
            proof = [{"kind": "reference", "text": "Invented record UAT-01"}]
            if state == "assessed":
                body = {"fiscal_year": year, "outcome": "partially_achieved", "evidence": proof}
                note = "Two of three teams use the shared schedule"
                self.post("owner", f"{path}/assessments", {**body, "note": note})
                continue
            self.post("finance", f"{path}/validate", {"note": "Basis agreed"})
            body = {"fiscal_year": year, "amount": actual, "evidence": proof}
            found = self.post("owner", f"{path}/actuals", body)
            if state != "confirmed" or not found:
                continue
            row = found if "fiscal_year" in found else found["actuals"][0]
            share = [
                {"card_id": self.ids[p], "amount": actual, "rationale": "Only this project"}
                for p in projects
            ]
            body = {"finance_reference": "UAT-FIN-001", "allocations": share}
            self.post("finance", f"{path}/actuals/{row['id']}/confirm", body)

    # ── DGA evidence pack ────────────────────────────────────────────────

    def evidence_pack(self) -> None:
        """Answer each source requirement from what the repository really holds.

        Met only when an approved card shows it. Applicable but empty is a gap.
        What nobody looked at stays not assessed.
        """
        report = self.call("architect", "GET", "/reports/govorg/dga-evidence")
        rows = report.get("requirements", [])
        full = {k: self.call("architect", "GET", f"/cards/{i}") for k, i in self.ids.items()}
        approved = defaultdict(list)
        for key, card in full.items():
            if card.get("approval_status") == "APPROVED":
                approved[card["type"]].append(key)
        kinds = {}
        for t in self.call("admin", "GET", "/metamodel/relation-types").get("items", []):
            for mark in (t.get("source_ref"), t["key"]):
                kinds[mark] = t["key"]
        key_of = {i: k for k, i in self.ids.items()}
        linked: dict[str, str] = {}
        for r in self.call("architect", "GET", "/relations").get("items", []):
            ends = [key_of.get(r["source_id"]), key_of.get(r["target_id"])]
            if all(e and full[e].get("approval_status") == "APPROVED" for e in ends):
                linked.setdefault(r["type"], ends[0])
        answers: dict[tuple, list[str]] = defaultdict(list)
        for row in rows:
            found = approved[row["types"][0]] if row["types"] else []
            block = row["id"].split(" #")[0]
            if row["id"] == s.PACK_EXCEPTION[0]:
                continue
            if block in s.PACK_NOT_APPLICABLE:
                answers["not_applicable", None, s.PACK_NOT_APPLICABLE[block]].append(row["id"])
            elif row["kind"] == "relationship":
                proof = linked.get(kinds.get(row["elements"][0], ""))
                if proof:
                    said = "The link is recorded between two approved cards."
                    answers["compliant", proof, said].append(row["id"])
            elif not found:
                said = "No approved card of this kind yet."
                answers["non_compliant", None, said].append(row["id"])
            elif row["kind"] == "block":
                answers["compliant", found[0], "Approved card in the repository."].append(row["id"])
            else:
                fields = [e.rsplit(".", 1)[-1] for e in row["elements"] if ".attributes." in e]
                proof = next(
                    (k for k in found if all((full[k]["attributes"] or {}).get(f) for f in fields)),
                    None,
                )
                if proof:
                    said = "The attribute is filled on an approved card."
                    answers["compliant", proof, said].append(row["id"])
                else:
                    said = "The attribute is empty on every approved card."
                    answers["non_compliant", None, said].append(row["id"])
        self.pack("[UAT] DGA evidence pack 1", "First full review", answers, "approved")
        later = {k: v[:6] for k, v in list(answers.items())[:8]}
        self.pack("[UAT] DGA evidence pack 2", "Second review, being prepared", later, "draft")

    def pack(self, title: str, scope: str, answers: dict[tuple, list[str]], state: str) -> None:
        body = {"kind": "dga_evidence", "title": title, "as_of": day(0)}
        body["scope"] = f"{scope}. {s.SYNTHETIC}"
        made = self.post("architect", "/architecture-assessments", body)
        if not made:
            return
        path = f"/architecture-assessments/{made['id']}"
        for (result, card, said), criteria in answers.items():
            body = {"criteria": criteria, "result": result, "evidence": said}
            body["card_id"] = self.ids[card] if card else None
            self.call("architect", "PUT", f"{path}/requirements", body)
        if state == "draft":
            return
        criterion, card, exception = s.PACK_EXCEPTION
        body = {
            "criterion": criterion,
            "result": "approved_exception",
            "card_id": self.ids[card],
            "exception_id": self.records[exception],
            "evidence": "The approved exception covers the legacy tool until it retires.",
        }
        self.post("architect", f"{path}/items", body)
        self.decide_assessment(made["id"], state, None)


def main() -> int:
    base = os.environ["GOVORG_TEST_URL"].rstrip("/")
    if urlparse(base).hostname not in ("127.0.0.1", "localhost"):
        print("Refused: this loads test data and runs only against this computer.")
        return 2
    email, password = os.environ["GOVORG_TEST_EMAIL"], os.environ["GOVORG_TEST_PASSWORD"]
    load = Loader(base)
    load.sign_in("admin", email, password).raise_for_status()
    if load.call("admin", "GET", "/metamodel/release").get("profile") != "govorg":
        print("Refused: this is not a GovOrg workspace.")
        return 2
    if load.call("admin", "GET", "/cards?page_size=1").get("total"):
        print("Refused: the workspace already holds cards.")
        return 2
    for step in (
        *(load.workspace, load.people, load.cards, load.evidence, load.capabilities, load.kpis),
        *(load.rules, load.decisions, load.alignment, load.risks, load.delivery, load.benefits),
        *(load.approve_cards, load.evidence_pack),
    ):
        step()
        print(f"{step.__name__}: {len(load.failed)} refused so far", flush=True)
    print(f"{len(load.ids)} cards; sign-ins in {LOGINS.name}")
    for line in load.failed:
        print("FAILED", line)
    return 1 if load.failed else 0


if __name__ == "__main__":
    sys.exit(main())
