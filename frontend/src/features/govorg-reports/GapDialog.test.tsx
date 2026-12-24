import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));
vi.mock("@/components/CardPicker", () => import("@/test/govorgReports").then((m) => m.cardPickerModule()));
vi.mock("@/components/UserMultiSelect", () => import("@/test/govorgReports").then((m) => m.userPickerModule()));
vi.mock("@/features/reports/ReportShell", () => import("@/test/govorgReports").then((m) => m.reportShellModule()));
vi.mock("@/features/reports/MetricCard", () => import("@/test/govorgReports").then((m) => m.metricCardModule()));

import { setSemanticProfile } from "@/lib/semantics";
import { mockApi } from "@/test/apiMock";
import { choose, exported, field, metrics, payload, press, say, tables, withGovorgMetamodel } from "@/test/govorgReports";
import { renderWithProviders } from "@/test/render";
import CapabilityGapsReport from "./CapabilityGapsReport";
import GapDialog from "./GapDialog";
import type { Gap } from "./types";

const GAP: Gap = {
  ...(payload("gap") as unknown as Gap),
  id: "g1",
  status: "open",
  progress: { assessed_on: "2026-12-01", current_level: 3, current_coverage: "not_assessed", remaining_gap: 1, target_met: false },
  closure_evidence: null,
  decided_by: null,
  can_edit: true,
  can_approve: true,
};
const REVISION: Gap["target_revisions"][number] = {
  revision: 2,
  status: "proposed",
  target_level: 5,
  acceptance_criteria: null,
  source: "Board",
  reason: "New law",
  proposed_by: { id: "u", display_name: "Proposer" },
  decided_by: null,
};
const onChanged = vi.fn();
const onClose = vi.fn();
function open(change: Partial<Gap> = {}) {
  mockApi.on("get", "/architecture-gaps/g1", { ...GAP, ...change });
  return renderWithProviders(<GapDialog id="g1" onClose={onClose} onChanged={onChanged} />);
}
const loaded = () => screen.findByText(/GAP-000001/);
const steps = () =>
  within(screen.getByRole("dialog"))
    .getAllByRole("button")
    .map((b) => b.textContent)
    .filter((text) => text !== "Close" && text !== GAP.projects[0].name);

beforeEach(() => {
  mockApi.reset();
  vi.clearAllMocks();
  withGovorgMetamodel();
  setSemanticProfile("govorg");
  mockApi.on("post", /./, {});
  mockApi.on("put", /./, {});
});

describe("which steps are offered", () => {
  it.each<[string, Partial<Gap>, string[]]>([
    ["open", {}, ["linkProject", "proposeTarget", "submitClosure", "withdraw"]],
    ["open with a proposed target", { target_revisions: [REVISION] }, ["linkProject", "submitClosure", "decideTarget", "withdraw"]],
    ["open, for a preparer", { can_approve: false }, ["linkProject", "proposeTarget", "submitClosure"]],
    ["open, for an approver", { can_edit: false }, ["withdraw"]],
    ["waiting for its closure", { status: "closure_submitted" }, ["decideClosure", "withdraw"]],
    ["waiting, for a preparer", { status: "closure_submitted", can_approve: false }, []],
    ["closed", { status: "closed" }, []],
    ["withdrawn", { status: "withdrawn" }, []],
  ])("%s", async (_, change, expected) => {
    open(change);
    await loaded();
    expect(steps()).toEqual(expected.map((k) => say(`gap.${k}`)));
  });
});

describe("what each step sends", () => {
  const sent = (method: "post" | "put") => mockApi.callsOf(method).map((c) => [c.path, c.body]);

  it("a project that is part of the plan", async () => {
    const { user } = open();
    await loaded();
    await press(user, say("gap.linkProject"));
    await press(user, `pick ${say("project")}`);
    await press(user, "Save");
    await waitFor(() => expect(sent("put")).toEqual([["/architecture-gaps/g1/projects", { project_id: "picked-card", note: null }]]));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(mockApi.callsOf("get")).toHaveLength(2);
  });

  it("a new target level as a number, with its source and reason", async () => {
    const { user } = open();
    await loaded();
    await press(user, say("gap.proposeTarget"));
    await choose(user, say("capability.target"), "5");
    await user.type(field(say("assess.targetSource")), "Board");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await user.type(field(say("reason")), "New law");
    await press(user, "Save");
    await waitFor(() =>
      expect(sent("post")).toEqual([
        ["/architecture-gaps/g1/target-revisions", { target_level: 5, acceptance_criteria: null, source: "Board", reason: "New law" }],
      ]),
    );
  });

  it("a new target of a coverage gap is its criteria, never a level", async () => {
    const { user } = open({ basis: "coverage", target: { revision: 1, level: null, acceptance_criteria: "Old criteria" } });
    await loaded();
    await press(user, say("gap.proposeTarget"));
    expect(field(say("assess.criteria"))).toHaveValue("Old criteria");
    expect(screen.queryByLabelText(new RegExp(say("capability.target")))).toBeNull();
    await user.type(field(say("assess.targetSource")), "S");
    await user.type(field(say("reason")), "R");
    await press(user, "Save");
    await waitFor(() => expect(sent("post")[0][1]).toEqual({ acceptance_criteria: "Old criteria", source: "S", reason: "R", target_level: null }));
  });

  it.each([
    ["decideTarget", { target_revisions: [REVISION] }, "reject", "target-revisions/decide", "reject"],
    ["decideClosure", { status: "closure_submitted" }, "return", "decide-closure", "return"],
    ["decideClosure", { status: "closure_submitted" }, "approve", "decide-closure", "approve"],
  ] as const)("%s: %s", async (step, change, choice, path, decision) => {
    const { user } = open(change as unknown as Partial<Gap>);
    await loaded();
    await press(user, say(`gap.${step}`));
    await choose(user, say("decision"), say(choice));
    await press(user, "Save");
    await waitFor(() => expect(sent("post")).toEqual([[`/architecture-gaps/g1/${path}`, { decision, note: null }]]));
  });

  it.each([
    ["submitClosure", "evidence", "submit-closure"],
    ["withdraw", "reason", "withdraw"],
  ])("%s needs its text", async (step, key, path) => {
    const { user } = open();
    await loaded();
    await press(user, say(`gap.${step}`));
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await user.type(field(say(key)), "Because");
    await press(user, "Save");
    await waitFor(() => expect(sent("post")).toEqual([[`/architecture-gaps/g1/${path}`, { [key]: "Because" }]]));
  });

  it("takes a project out of the plan, and says when that is refused", async () => {
    mockApi.fail("delete", /./, 409, { code: "no_trace" });
    const { user } = open();
    await loaded();
    const remove = () => user.click(screen.getByTestId("CancelIcon"));
    await remove();
    expect(await screen.findByRole("alert")).toHaveTextContent(say("error.no_trace"));
    expect(onChanged).not.toHaveBeenCalled();
    mockApi.on("delete", /./, {});
    await remove();
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(mockApi.callsOf("delete")[1].path).toBe(`/architecture-gaps/g1/projects/${GAP.projects[0].id}`);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("what is shown", () => {
  it("the gap as it was opened beside what is left of it", async () => {
    open({ target_revisions: [REVISION], closure_evidence: "Report 3", decided_by: { id: "x", display_name: "Approver" }, finding: "Slow" });
    await loaded();
    const seen = screen.getByRole("dialog").textContent ?? "";
    for (const text of [
      say("gap.levelsOf", { current: 2, target: 4, gap: 2 }),
      say("gap.levelsOf", { current: 3, target: 4, gap: 1 }),
      `${say("gap.lastAssessed")}01 Dec 2026`,
      `2. ${say("gap.revision.proposed")} · 5 · Board · New law · Proposer`,
      `${say("gap.closureEvidence")}Report 3`,
      `${say("decidedBy")}Approver`,
      `${say("gap.finding")}Slow`,
    ])
      expect(seen).toContain(text);
  });

  it("a coverage gap in words, and an absent reassessment as absent", async () => {
    open({
      basis: "coverage",
      projects: [],
      original: { ...GAP.original, current_coverage: "not_met" },
      progress: { assessed_on: null, current_level: null, current_coverage: null, remaining_gap: null, target_met: null },
    });
    await loaded();
    const seen = screen.getByRole("dialog").textContent ?? "";
    expect(seen).toContain(`${say("assess.coverage")}${say("coverage.not_met")}`);
    expect(seen).toContain(`${say("assess.coverage")}${say("coverage.not_assessed")}`);
    expect(seen).toContain(say("gap.noReassessment"));
    expect(seen).toContain(`${say("gap.projects")}${say("none")}`);
  });

  it("the error when it cannot be read", async () => {
    mockApi.fail("get", "/architecture-gaps/g1", 404);
    renderWithProviders(<GapDialog id="g1" onClose={onClose} onChanged={onChanged} />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(steps()).toEqual([]);
  });
});

describe("the register", () => {
  const rows = [
    GAP,
    { ...GAP, id: "g2", reference: "GAP-000002", status: "withdrawn", basis: "coverage", projects: [], original: { ...GAP.original, gap: null, current_coverage: "not_met" }, target: { revision: 1, level: null, acceptance_criteria: "Written" }, progress: { ...GAP.progress, current_coverage: null, remaining_gap: null } },
    { ...GAP, id: "g3", reference: "GAP-000003", progress: { ...GAP.progress, current_level: null } },
  ];

  it("counts each status apart: withdrawn is not closed", async () => {
    mockApi.on("get", /^\/architecture-gaps\?/, rows);
    renderWithProviders(<CapabilityGapsReport />);
    await screen.findByText("GAP-000001");
    expect(metrics()).toEqual([
      `${say("gap.status.open")}: 2`,
      `${say("gap.status.closure_submitted")}: 0`,
      `${say("gap.status.closed")}: 0`,
      `${say("gap.status.withdrawn")}: 1`,
    ]);
    const project = GAP.projects[0].name;
    expect(tables()[0].slice(1)).toEqual([
      ["GAP-000001", "Application review", say("gap.basisOf.maturity"), say("gap.status.open"), "2", "3", "4", "1", project],
      ["GAP-000002", "Application review", say("gap.basisOf.coverage"), say("gap.status.withdrawn"), "—", say("coverage.not_met"), "Written", "—", say("gap.noPlan")],
      ["GAP-000003", "Application review", say("gap.basisOf.maturity"), say("gap.status.open"), "2", "2", "4", "1", project],
    ]);
    expect(exported()[say("gap.title")]).toHaveLength(4);
  });

  it("filters by status, opens a row, and reads again after a change", async () => {
    mockApi.on("get", /^\/architecture-gaps\?/, rows);
    mockApi.on("get", "/architecture-gaps/g1", GAP);
    const { user } = renderWithProviders(<CapabilityGapsReport />);
    await screen.findByText("GAP-000001");
    await choose(user, say("status"), say("gap.status.closed"));
    await waitFor(() =>
      expect(mockApi.callsOf("get").map((c) => c.path)).toEqual(["/architecture-gaps?limit=500", "/architecture-gaps?limit=500&status=closed"]),
    );
    await user.click(screen.getByText("GAP-000001"));
    await screen.findByText("GAP-000001 · Application review");
    await press(user, say("gap.withdraw"));
    await user.type(field(say("reason")), "Dropped");
    await press(user, "Save");
    await waitFor(() => expect(mockApi.callsOf("get", /limit=500/)).toHaveLength(3));
  });
});
