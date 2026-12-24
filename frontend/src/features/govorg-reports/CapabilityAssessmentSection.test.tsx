import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));
vi.mock("@/components/CardPicker", () => import("@/test/govorgReports").then((m) => m.cardPickerModule()));
vi.mock("@/components/UserMultiSelect", () => import("@/test/govorgReports").then((m) => m.userPickerModule()));
vi.mock("@/features/reports/ReportShell", () => import("@/test/govorgReports").then((m) => m.reportShellModule()));
vi.mock("@/features/reports/MetricCard", () => import("@/test/govorgReports").then((m) => m.metricCardModule()));

import { setSemanticProfile } from "@/lib/semantics";
import { mockApi } from "@/test/apiMock";
import { choose, field, named, press, say, withGovorgMetamodel } from "@/test/govorgReports";
import { renderWithProviders } from "@/test/render";
import CapabilityAssessmentSection from "./CapabilityAssessmentSection";
import type { CapabilityAssessment, CapabilityAssessments, Gap } from "./types";

const person = (display_name: string) => ({ id: display_name, display_name });
const ASSESSMENT: CapabilityAssessment = {
  id: "a1",
  status: "draft",
  assessed_on: "2026-11-01",
  scope: "Whole unit",
  current_level: 2,
  current_coverage: "partially_met",
  evidence: "Measured",
  target_level: null,
  target_criteria: null,
  target_source: null,
  target_approved_by: null,
  target_approved_at: null,
  created_by: person("Preparer"),
  reviewed_by: null,
  review_note: null,
  confirmed_by: null,
  confirmed_for: null,
} as CapabilityAssessment;
const RIGHTS = { can_edit: true, can_review: true, can_confirm: true, can_approve: true, can_delegate: false };
const TARGET = { target_level: 4, target_criteria: "All steps defined", target_source: "Decision 9" };
const APPROVED = { ...TARGET, target_approved_at: "2026-11-05", target_approved_by: person("Approver") };
const PATH = "/cards/c1/capability-assessments";

function open(assessments: Partial<CapabilityAssessment>[], rest: Partial<CapabilityAssessments> = {}) {
  mockApi.on("get", PATH, {
    latest_recorded: { level: 3, assessed_on: "2026-12-01", confirmed: false },
    latest_confirmed: null,
    assessments: assessments.map((a, i) => ({ ...ASSESSMENT, id: `a${i + 1}`, ...a })),
    gaps: [],
    delegations: [],
    ...RIGHTS,
    ...rest,
  });
  return renderWithProviders(<CapabilityAssessmentSection cardId="c1" />);
}
const loaded = () => screen.findByText(new RegExp(say("assess.latestRecorded")));
const steps = () =>
  screen
    .getAllByRole("button")
    .map((b) => b.textContent)
    .filter((text) => !text?.includes(say("assess.title")));

beforeEach(() => {
  mockApi.reset();
  withGovorgMetamodel();
  setSemanticProfile("govorg");
  mockApi.on("post", /./, {});
  mockApi.on("patch", /./, {});
  mockApi.on("delete", /./, {});
});

describe("which steps are offered", () => {
  const start = say("assess.new");
  it.each<[string, Partial<CapabilityAssessment>, string[]]>([
    ["draft", {}, ["assess.edit", "assess.submit", "assess.discard"]],
    ["draft with an approved target", APPROVED, ["assess.edit", "assess.submit"]],
    ["draft with a proposed target", TARGET, ["assess.edit", "assess.submit", "assess.discard", "assess.approveTarget"]],
    ["submitted", { status: "submitted" }, ["assess.review"]],
    ["reviewed", { status: "reviewed" }, ["assess.confirm"]],
    ["confirmed without a target", { status: "confirmed" }, ["assess.setTarget", start]],
    ["confirmed with a proposed target", { status: "confirmed", ...TARGET }, ["assess.setTarget", "assess.approveTarget", start]],
    ["confirmed with an approved target", { status: "confirmed", ...APPROVED }, ["assess.openGap.maturity", "assess.openGap.coverage", start]],
    ["target met", { status: "confirmed", ...APPROVED, current_level: 4, current_coverage: "met" }, [start]],
    ["replaced", { status: "superseded", ...TARGET }, [start]],
  ])("%s", async (_, assessment, expected) => {
    open([assessment]);
    await loaded();
    expect(steps()).toEqual(expected.map((k) => (k === start ? k : say(k))));
  });

  it("a second gap on the same basis is not offered while one is open", async () => {
    const gap = { id: "g1", reference: "GAP-000001", basis: "maturity", status: "open" } as Gap;
    open([{ status: "confirmed", ...APPROVED }], { gaps: [gap] });
    await loaded();
    expect(steps()).not.toContain(say("assess.openGap.maturity"));
    expect(steps()).toContain(say("assess.openGap.coverage"));
  });

  it("a reader is offered none", async () => {
    open([{}, { status: "submitted" }, { status: "reviewed" }, { status: "confirmed", ...TARGET }], {
      can_edit: false,
      can_review: false,
      can_confirm: false,
      can_approve: false,
    });
    await loaded();
    expect(steps()).toEqual([]);
  });
});

describe("what each step sends", () => {
  it("a new assessment, its levels as numbers", async () => {
    const { user } = open([]);
    await loaded();
    expect(screen.getByText(say("assess.none"))).toBeInTheDocument();
    await press(user, say("assess.new"));
    await user.type(field(say("assess.scope")), "Unit A");
    await choose(user, say("assess.level"), "3");
    await press(user, "Save");
    await waitFor(() => expect(mockApi.callsOf("post")).toHaveLength(1));
    expect(mockApi.callsOf("post")[0]).toMatchObject({
      path: PATH,
      body: { scope: "Unit A", current_level: 3, current_coverage: "not_assessed", evidence: null, target_level: null },
    });
    await waitFor(() => expect(mockApi.callsOf("get", PATH)).toHaveLength(2));
  });

  it("an edit sends only what changed, so nobody becomes the target's proposer by accident", async () => {
    const { user } = open([TARGET]);
    await loaded();
    await press(user, say("assess.edit"));
    await user.type(field(say("evidence")), " again");
    await press(user, "Save");
    await waitFor(() => expect(mockApi.callsOf("patch")).toHaveLength(1));
    expect(mockApi.callsOf("patch")[0]).toMatchObject({ path: "/capability-assessments/a1", body: { evidence: "Measured again" } });
    expect(Object.keys(mockApi.callsOf("patch")[0].body as object)).toEqual(["evidence"]);
  });

  it.each([
    ["submit", { status: "draft" }, "post", "/submit"],
    ["discard", { status: "draft" }, "delete", ""],
    ["confirm", { status: "reviewed" }, "post", "/confirm"],
    ["approveTarget", { status: "confirmed", ...TARGET }, "post", "/approve-target"],
  ] as const)("%s", async (key, assessment, method, path) => {
    const { user } = open([assessment as Partial<CapabilityAssessment>]);
    await loaded();
    await press(user, say(`assess.${key}`));
    expect(screen.getByText(say(`assess.${key}Help`))).toBeInTheDocument();
    await press(user, say(`assess.${key}`));
    await waitFor(() => expect(mockApi.callsOf(method).map((c) => c.path)).toEqual([`/capability-assessments/a1${path}`]));
  });

  it("a review with its decision", async () => {
    const { user } = open([{ status: "submitted" }]);
    await loaded();
    await press(user, say("assess.review"));
    await choose(user, say("decision"), say("return"));
    await user.type(field(say("note")), "Evidence is missing");
    await press(user, "Save");
    await waitFor(() =>
      expect(mockApi.callsOf("post")[0]).toMatchObject({
        path: "/capability-assessments/a1/review",
        body: { decision: "return", note: "Evidence is missing" },
      }),
    );
  });

  it("a target on a confirmed assessment", async () => {
    const { user } = open([{ status: "confirmed" }]);
    await loaded();
    await press(user, say("assess.setTarget"));
    await choose(user, say("capability.target"), "5");
    await press(user, "Save");
    await waitFor(() =>
      expect(mockApi.callsOf("patch")[0].body).toEqual({ target_level: 5, target_criteria: null, target_source: null }),
    );
  });

  it("a coverage gap needs a finding", async () => {
    const { user } = open([{ status: "confirmed", ...APPROVED }]);
    await loaded();
    await press(user, say("assess.openGap.coverage"));
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await user.type(field(say("gap.finding")), "Two steps are missing");
    await press(user, "Save");
    await waitFor(() =>
      expect(mockApi.callsOf("post")[0]).toMatchObject({
        path: "/architecture-gaps",
        body: { card_id: "c1", basis: "coverage", finding: "Two steps are missing" },
      }),
    );
  });
});

describe("delegation", () => {
  const delegations = [
    { id: "d1", delegate: person("Deputy"), valid_until: "2027-01-31", reason: "Leave", revoked_at: null },
    { id: "d2", delegate: null, valid_until: "2026-06-30", reason: "Leave", revoked_at: "2026-05-01" },
  ];

  it("the owner names a person until a day, and ends it", async () => {
    const { user } = open([], { can_delegate: true, delegations });
    await loaded();
    expect(screen.getByText(say("assess.delegated", { name: "Deputy", date: "31 Jan 2027" }))).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`${say("assess.delegationEnded")}$`))).toHaveTextContent("—");
    expect(screen.getAllByRole("button", { name: say("assess.revoke") })).toHaveLength(1);
    await press(user, say("assess.revoke"));
    await user.click(screen.getAllByRole("button", { name: say("assess.revoke") }).slice(-1)[0]);
    await waitFor(() => expect(mockApi.callsOf("post")[0].path).toBe("/assessment-delegations/d1/revoke"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await press(user, say("assess.delegate"));
    await press(user, `pick ${say("assess.delegateTo")}`);
    await user.type(field(say("reason")), "Travel");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    fireEvent.change(field(say("assess.validUntil")), { target: { value: "2027-02-28" } });
    await press(user, "Save");
    await waitFor(() =>
      expect(mockApi.callsOf("post")[1]).toMatchObject({
        path: "/cards/c1/assessment-delegations",
        body: { user_id: "picked-person", valid_until: "2027-02-28", reason: "Travel" },
      }),
    );
  });

  it("others see the delegation without its steps", async () => {
    open([], { delegations });
    await loaded();
    expect(screen.queryByRole("button", { name: named(say("assess.revoke")) })).toBeNull();
    expect(screen.queryByRole("button", { name: named(say("assess.delegate")) })).toBeNull();
  });
});

describe("what is shown", () => {
  it("tells the recorded level from the confirmed one, and who did what", async () => {
    open(
      [
        {
          status: "confirmed",
          ...APPROVED,
          reviewed_by: person("Reviewer"),
          review_note: "Fine",
          confirmed_by: person("Deputy"),
          confirmed_for: person("Owner"),
        } as Partial<CapabilityAssessment>,
        { status: "superseded", current_level: null, confirmed_by: person("Owner"), target_criteria: "Later" } as Partial<CapabilityAssessment>,
      ],
      { latest_confirmed: { level: 2, assessed_on: "2026-11-01", confirmed_by: null, confirmed_for: null } },
    );
    expect(await loaded()).toHaveTextContent(
      `${say("assess.latestRecorded")}: 3 (01 Dec 2026) · ${say("assess.latestConfirmed")}: 2 (01 Nov 2026)`,
    );
    const seen = document.body.textContent ?? "";
    for (const text of [
      `${say("capability.target")}: 4 · All steps defined · Decision 9 · ${say("assess.targetApproved")}`,
      `${say("capability.target")}: Later · ${say("assess.targetProposed")}`,
      `${say("assess.level")}: ${say("notAssessed")} · ${say("assess.coverage")}: ${say("coverage.partially_met")}`,
      `${say("evidence")}: Measured`,
      `${say("reviewNote")}: Fine`,
      [
        say("assess.by.prepared", { name: "Preparer" }),
        say("assess.by.reviewed", { name: "Reviewer" }),
        say("assess.by.confirmedFor", { name: "Deputy", owner: "Owner" }),
        say("assess.by.target", { name: "Approver" }),
      ].join(" · "),
      `${say("assess.by.prepared", { name: "Preparer" })} · ${say("assess.by.confirmed", { name: "Owner" })}`,
    ])
      expect(seen).toContain(text);
  });

  it("says why it cannot be read", async () => {
    mockApi.fail("get", PATH, 403, "no");
    renderWithProviders(<CapabilityAssessmentSection cardId="c1" />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  it("opens a gap from its reference", async () => {
    const gap = { id: "g1", reference: "GAP-000001", basis: "maturity", status: "closed" } as Gap;
    mockApi.fail("get", "/architecture-gaps/g1", 404);
    const { user } = open([], { gaps: [gap] });
    await loaded();
    await press(user, `GAP-000001 · ${say("gap.status.closed")}`);
    expect(await screen.findByRole("dialog")).toHaveTextContent(say("gap.title"));
  });
});
