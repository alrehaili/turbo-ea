/**
 * The board page: which step the server offers, what a decision sends, and
 * how a recorded, replaced or voided decision reads.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));
vi.mock("@/components/UserMultiSelect", () => import("@/test/govorgReports").then((m) => m.userPickerModule()));
vi.mock("@/features/decision-implementation/DecisionImplementationPanel", () => ({
  default: (p: { kind: string; decisionId: string }) => <div data-testid={`work-${p.kind}`}>{p.decisionId}</div>,
}));
vi.mock("@/features/decision-implementation/ImplementationQueue", () => ({ default: () => <div /> }));
vi.mock("@/features/grc/risk/LinkedRisksList", () => ({ default: () => <div /> }));

import { mockApi } from "@/test/apiMock";
import { renderWithProviders } from "@/test/render";
import ArchitectureReviewBoard from "./ArchitectureReviewBoard";
import type { BoardCondition, ReviewAction, ReviewDetail } from "./types";

const ACTIONS: ReviewAction[] = ["edit", "delete", "defer", "decide", "link_assessment", "record", "confirm", "replace", "void"];
const may = (...on: ReviewAction[]) =>
  Object.fromEntries(ACTIONS.map((a) => [a, on.includes(a)])) as Record<ReviewAction, boolean>;

const DETAIL: ReviewDetail = {
  id: "r1",
  title: "Billing platform",
  subject: { id: "c1", name: "Billing", type: "Project" },
  summary: null,
  status: "scheduled",
  decision_notes: null,
  decided_at: null,
  decision_date: null,
  decision_date_is_entry: false,
  origin: "live",
  in_force: false,
  replaced_on: null,
  replaced_kind: null,
  voided_at: null,
  raised_by: { id: "u1", display_name: "Rana Raiser" },
  decision_makers: [],
  decided_by: null,
  recorded_by: null,
  recorded_at: null,
  confirmed_by: null,
  confirmed_at: null,
  proposed: null,
  proposed_date: null,
  committee: null,
  meeting_date: null,
  participants: null,
  minutes_reference: null,
  evidence: [],
  earlier_approval: null,
  voided_by: null,
  void_reason: null,
  earlier: null,
  later: [],
  conditions: [],
  governance: {
    connected: true,
    is_project: true,
    review_need: "ungoverned",
    gate: "in_review",
    approval: "none",
    warnings: [],
    missing: [],
    assessment: { id: "s1", title: "Billing check", status: "reviewed", reviewed_at: "2026-12-01T00:00:00Z" },
    assessment_withheld: false,
  },
  actions: may(),
  context: {
    impact: { total_affected: 4, critical_count: 1, risk_count: 2 },
    risks: [{ id: "k1", reference: "R-1", title: "Outage", level: "high", status: "open" }],
    adrs: [],
    exceptions: [],
  },
};
const CONDITION: BoardCondition = {
  id: "k9",
  text: "Name a data owner",
  evidence_required: "Signed letter",
  criterion: "ownership",
  owner: { id: "u2", display_name: "Omar Owner" },
  due_date: "2027-03-31",
  original_due_date: "2027-02-28",
  state: "open",
  overdue: true,
  closed_at: null,
  waived_by: null,
  waived_at: null,
  waive_reason: null,
  can_waive: true,
};

async function open(over: Partial<ReviewDetail> = {}) {
  const detail = { ...DETAIL, ...over };
  mockApi.on("get", "/arb", [detail]);
  mockApi.on("get", "/arb/r1", detail);
  const view = renderWithProviders(<ArchitectureReviewBoard />, { route: "/arb?review=r1" });
  const dialog = await screen.findByRole("dialog");
  return { ...view, dialog };
}
const topDialog = () => screen.getAllByRole("dialog").slice(-1)[0];
const pick = async (label: RegExp, option: string) => {
  fireEvent.mouseDown(within(topDialog()).getByLabelText(label));
  fireEvent.click(await screen.findByRole("option", { name: option }));
};
const type = (label: RegExp, value: string) =>
  fireEvent.change(within(topDialog()).getByLabelText(label), { target: { value } });
const click = (name: string) => fireEvent.click(within(topDialog()).getByRole("button", { name }));

beforeEach(() => {
  mockApi.reset();
  mockApi.on("get", "/arb/r1/transitions", { recorded: false, transitions: [] });
  mockApi.on("get", /^\/architecture-assessments\?/, []);
});

describe("reading a review", () => {
  it("opens from the list and names the scope of each risk count", async () => {
    mockApi.on("get", "/arb", [DETAIL]);
    mockApi.on("get", "/arb/r1", DETAIL);
    renderWithProviders(<ArchitectureReviewBoard />);
    fireEvent.click(await screen.findByText("Billing platform"));
    expect(await screen.findByText("Risks on connected cards: 2")).toBeInTheDocument();
    expect(screen.getByText("Risks on the subject card (1)")).toBeInTheDocument();
  });

  it("shows no label without a value", async () => {
    const { dialog } = await open({
      status: "approved",
      decision_date: "2026-12-27",
      conditions: [{ ...CONDITION, due_date: null, original_due_date: null }],
    });
    expect(within(dialog).getByText("Raised by:")).toBeInTheDocument();
    expect(within(dialog).queryByText("Evidence:")).not.toBeInTheDocument();
    expect(within(dialog).queryByText("Later reviews:")).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/^Due/)).not.toBeInTheDocument();
  });

  it.each([
    [0, false],
    [1, true],
  ])("alarms about %i critical cards: %s", async (critical_count, red) => {
    const { dialog } = await open({
      context: { ...DETAIL.context, impact: { total_affected: 4, critical_count, risk_count: 2 } },
    });
    const chip = within(dialog).getByText(`Critical: ${critical_count}`).closest(".MuiChip-root")!;
    expect(chip.classList.contains("MuiChip-colorError")).toBe(red);
  });

  it("hides the connected-card risk count when risks are withheld", async () => {
    await open({ context: { ...DETAIL.context, impact: { total_affected: 4, critical_count: 1, risk_count: null } } });
    expect(screen.getByText("Risks on the subject card (1)")).toBeInTheDocument();
    expect(screen.queryByText(/Risks on connected cards/)).toBeNull();
  });

  it("offers no step the server does not offer", async () => {
    const { dialog } = await open();
    expect(within(dialog).getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual(["Close"]);
  });

  it("says what an approval still needs, and links the assessment of the project", async () => {
    await open({ governance: { ...DETAIL.governance, missing: ["applicability_undetermined"], warnings: ["started_without_approval"] } });
    const project = screen.getByTestId("review-project");
    expect(project).toHaveTextContent("First record whether this project needs an EA review.");
    expect(project).toHaveTextContent("The project started without an approval.");
    expect(within(project).getByRole("link", { name: /Billing check/ })).toHaveAttribute(
      "href",
      "/reports/project-alignment?project=c1",
    );
  });

  it("a recorded decision reads as waiting; who decided is not who entered it", async () => {
    await open({
      status: "recorded",
      proposed: { outcome: "approved", reason: "As minuted", earlier_approval: null },
      proposed_date: "2026-10-05",
      decision_makers: [{ user_id: null, name: "Chair of the committee" }],
      recorded_by: { id: "u3", display_name: "Sami Secretary" },
      recorded_at: "2026-12-20T08:00:00Z",
    });
    const part = screen.getByTestId("review-decision");
    expect(part).toHaveTextContent("It does not count yet.");
    expect(part).toHaveTextContent("Decided by: Chair of the committee");
    expect(part).toHaveTextContent("Entered by: Sami Secretary");
    expect(part).not.toHaveTextContent("Decided on");
  });

  it("a replaced decision keeps its own outcome and names the later one", async () => {
    await open({
      status: "approved",
      decision_date: "2026-05-01",
      decision_date_is_entry: true,
      replaced_on: "2026-11-01",
      replaced_kind: "replacement",
      later: [{ id: "r2", title: "Second review", status: "rejected", kind: "replacement", decision_date: "2026-11-01", in_force: true }],
    });
    const part = screen.getByTestId("review-decision");
    expect(part).toHaveTextContent("Replaced by a later decision on");
    expect(part).toHaveTextContent("the day of the decision is not recorded");
    expect(within(part).getByRole("button", { name: "Second review" })).toBeInTheDocument();
    expect(screen.getAllByText("Approved").length).toBeGreaterThan(0);
  });

  it("says when a linked review cannot be opened", async () => {
    mockApi.on("get", "/arb", []);
    mockApi.fail("get", "/arb/gone", 404, "Review not found");
    renderWithProviders(<ArchitectureReviewBoard />, { route: "/arb?review=gone" });
    expect(await screen.findByText("GET /arb/gone failed")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("deciding", () => {
  const decideButton = () => within(topDialog()).getByRole("button", { name: "Record the decision" });

  it("sends the outcome, the reason and the deadline", async () => {
    mockApi.on("post", "/arb/r1/decide", {});
    await open({ actions: may("decide") });
    click("Decide");
    expect(decideButton()).toBeDisabled();
    await pick(/^Outcome/, "Approved");
    type(/^Reason/, "Fits the target");
    type(/Implementation deadline/, "2027-01-31");
    fireEvent.click(decideButton());
    await waitFor(() =>
      expect(mockApi.callsOf("post", "/arb/r1/decide").map((c) => c.body)).toEqual([
        { outcome: "approved", reason: "Fits the target", implementation_due_date: "2027-01-31" },
      ]),
    );
  });

  it("needs a reason of some length when nothing has to be implemented", async () => {
    mockApi.on("post", "/arb/r1/decide", {});
    await open({ actions: may("decide") });
    click("Decide");
    await pick(/^Outcome/, "Approved");
    type(/^Reason/, "Fine");
    fireEvent.click(within(topDialog()).getByLabelText("No implementation needed"));
    type(/Why no implementation is needed/, "Too short");
    expect(decideButton()).toBeDisabled();
    type(/Why no implementation is needed/, "Policy text only");
    fireEvent.click(decideButton());
    await waitFor(() =>
      expect(mockApi.callsOf("post", "/arb/r1/decide")[0]?.body).toEqual({
        outcome: "approved",
        reason: "Fine",
        implementation_disposition: "not_required",
        implementation_rationale: "Policy text only",
      }),
    );
  });

  it("an approval with conditions needs each condition complete", async () => {
    mockApi.on("post", "/arb/r1/decide", {});
    await open({ actions: may("decide") });
    click("Decide");
    await pick(/^Outcome/, "Approved with conditions");
    type(/^Reason/, "With one open point");
    expect(decideButton()).toBeDisabled();
    type(/What must be done/, "Name a data owner");
    type(/Expected evidence/, "Signed letter");
    type(/^Due date/, "2027-03-31");
    expect(decideButton()).toBeDisabled();
    click("pick Owner");
    fireEvent.click(decideButton());
    await waitFor(() =>
      expect(mockApi.callsOf("post", "/arb/r1/decide")[0]?.body).toEqual({
        outcome: "conditional",
        reason: "With one open point",
        conditions: [
          {
            text: "Name a data owner",
            evidence_required: "Signed letter",
            owner_id: "picked-person",
            due_date: "2027-03-31",
            criterion: null,
          },
        ],
      }),
    );
  });

  it("offers conditions only where the project workflow is connected", async () => {
    await open({ actions: may("decide"), governance: { ...DETAIL.governance, connected: false } });
    click("Decide");
    fireEvent.mouseDown(within(topDialog()).getByLabelText(/^Outcome/));
    expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual(["Approved", "Rejected"]);
  });

  it("asks what becomes of an approval in force, and takes over its open conditions", async () => {
    mockApi.on("post", "/arb/r1/decide", {});
    mockApi.on("get", "/arb/r0", { ...DETAIL, id: "r0", conditions: [CONDITION, { ...CONDITION, id: "k8", text: "Done", state: "closed" }] });
    await open({
      actions: may("decide"),
      earlier: { id: "r0", title: "First", status: "conditional", kind: "replacement", decision_date: "2026-01-01", in_force: true },
    });
    click("Decide");
    await pick(/^Outcome/, "Approved with conditions");
    type(/^Reason/, "Scope changed");
    fireEvent.click(await within(topDialog()).findByRole("button", { name: /Take over the open conditions.*\(1\)/ }));
    expect(decideButton()).toBeDisabled();
    await pick(/^The earlier approval/, "Is no longer valid");
    fireEvent.click(decideButton());
    await waitFor(() =>
      expect(mockApi.callsOf("post", "/arb/r1/decide")[0]?.body).toMatchObject({
        earlier_approval: "no_longer_valid",
        conditions: [{ text: "Name a data owner", owner_id: "u2", due_date: "2027-03-31", criterion: "ownership" }],
      }),
    );
  });

  it("keeps the dialog open and explains a refusal", async () => {
    mockApi.fail("post", "/arb/r1/decide", 403, { code: "self_approval", message: "no" });
    await open({ actions: may("decide") });
    click("Decide");
    await pick(/^Outcome/, "Rejected");
    type(/^Reason/, "No owner");
    fireEvent.click(decideButton());
    expect(await screen.findByText("The person who raised a review cannot decide it.")).toBeInTheDocument();
    expect(within(topDialog()).getByLabelText(/^Reason/)).toHaveValue("No owner");
  });
});

describe("a decision the committee has taken", () => {
  it("needs its date, who decided and evidence, and is sent for confirmation", async () => {
    mockApi.on("post", "/arb/r1/record", {});
    const { user } = await open({ actions: may("record") });
    click("Enter a past decision");
    await pick(/^Outcome/, "Rejected");
    type(/^Reason/, "As minuted");
    type(/^Date of the decision/, "2026-10-05");
    const send = within(topDialog()).getByRole("button", { name: "Send for confirmation" });
    await user.type(within(topDialog()).getByLabelText(/without an account/), "The chair{Enter}");
    expect(send).toBeDisabled();
    await user.type(within(topDialog()).getByLabelText(/^Evidence/), "Minutes 4{Enter}");
    fireEvent.click(send);
    await waitFor(() =>
      expect(mockApi.callsOf("post", "/arb/r1/record")[0]?.body).toEqual({
        outcome: "rejected",
        reason: "As minuted",
        decided_on: "2026-10-05",
        decision_makers: [{ name: "The chair" }],
        evidence: [{ kind: "reference", text: "Minutes 4" }],
      }),
    );
  });

  it("is confirmed or returned with a reason", async () => {
    mockApi.on("post", "/arb/r1/confirm", {});
    await open({ status: "recorded", actions: may("confirm") });
    click("Return");
    type(/^Reason/, "Wrong date");
    click("Return");
    await waitFor(() => expect(mockApi.callsOf("post", "/arb/r1/confirm")).toHaveLength(1));
    await waitFor(() => expect(screen.getAllByRole("dialog")).toHaveLength(1));
    click("Confirm");
    click("Confirm");
    await waitFor(() =>
      expect(mockApi.callsOf("post", "/arb/r1/confirm").map((c) => c.body)).toEqual([
        { decision: "return", reason: "Wrong date" },
        { decision: "confirm" },
      ]),
    );
  });
});

describe("after a decision", () => {
  it.each([
    ["Decide again", "replacement"],
    ["Correct", "correction"],
  ])("%s opens a new review that names this one", async (label, kind) => {
    mockApi.on("post", "/arb", { ...DETAIL, id: "r2" });
    mockApi.on("get", "/arb/r2", { ...DETAIL, id: "r2", title: "Follow-up" });
    mockApi.on("get", "/arb/r2/transitions", { recorded: false, transitions: [] });
    await open({ status: "approved", actions: may("replace") });
    click(label);
    click("Create");
    await waitFor(() =>
      expect(mockApi.callsOf("post", "/arb")[0]?.body).toEqual({ title: "Billing platform", supersedes_id: "r1", supersede_kind: kind }),
    );
    expect(await screen.findByText("Follow-up")).toBeInTheDocument();
  });

  it("voids with a reason", async () => {
    mockApi.on("post", "/arb/r1/void", {});
    await open({ status: "approved", actions: may("void") });
    click("Void");
    type(/^Reason/, "Entered on the wrong project");
    click("Void");
    await waitFor(() =>
      expect(mockApi.callsOf("post", "/arb/r1/void")[0]?.body).toEqual({ reason: "Entered on the wrong project" }),
    );
  });

  it("shows a condition with its work, and waives it with a reason", async () => {
    mockApi.on("post", "/arb/r1/conditions/k9/waive", {});
    await open({ status: "conditional", conditions: [CONDITION] });
    const row = screen.getByTestId("board-condition");
    expect(row).toHaveTextContent("Overdue");
    expect(row).toHaveTextContent("Omar Owner");
    expect(row).toHaveTextContent(/originally/);
    expect(screen.queryByTestId("work-arb_cond")).toBeNull();
    fireEvent.click(within(row).getByRole("button", { name: "Work and evidence" }));
    expect(screen.getByTestId("work-arb_cond")).toHaveTextContent("k9");
    fireEvent.click(within(row).getByRole("button", { name: "Waive condition" }));
    expect(within(topDialog()).getByText(/not counted as closed/)).toBeInTheDocument();
    type(/^Reason/, "The unit was closed");
    click("Waive condition");
    await waitFor(() =>
      expect(mockApi.callsOf("post", "/arb/r1/conditions/k9/waive")[0]?.body).toEqual({ reason: "The unit was closed" }),
    );
  });

  it("a waived condition has no work and says who waived it", async () => {
    await open({
      status: "conditional",
      conditions: [
        {
          ...CONDITION,
          state: "waived",
          overdue: false,
          can_waive: false,
          waived_by: { id: "u4", display_name: "Wafa Waiver" },
          waived_at: "2027-01-01T00:00:00Z",
          waive_reason: "The unit was closed",
        },
      ],
    });
    const row = screen.getByTestId("board-condition");
    expect(row).toHaveTextContent("Wafa Waiver");
    expect(within(row).queryAllByRole("button")).toHaveLength(0);
  });
});

describe("before a decision", () => {
  it("defers with a reason and may return the assessment", async () => {
    mockApi.on("post", "/arb/r1/defer", {});
    await open({ actions: may("defer") });
    click("Defer");
    type(/^Reason/, "Cost is missing");
    await pick(/Waiting for/, "The requester");
    await pick(/Return the assessment/, "Yes");
    click("Defer");
    await waitFor(() =>
      expect(mockApi.callsOf("post", "/arb/r1/defer")[0]?.body).toEqual({
        reason: "Cost is missing",
        delay_attribution: "requester",
        return_assessment: true,
      }),
    );
  });

  it("links only an open assessment that no other review has", async () => {
    mockApi.on("put", "/arb/r1/assessment", {});
    const row = (id: string, status: string, review_id: string | null = null) => ({ id, title: id, status, review_id });
    mockApi.on("get", /^\/architecture-assessments\?/, [
      row("free", "reviewed"),
      row("rejected", "rejected"),
      row("taken", "reviewed", "r5"),
    ]);
    await open({ actions: may("link_assessment"), governance: { ...DETAIL.governance, assessment: null } });
    await waitFor(() => expect(mockApi.callsOf("get", /architecture-assessments/)).toHaveLength(1));
    click("Link assessment");
    fireEvent.mouseDown(within(topDialog()).getByRole("combobox"));
    const names = (await screen.findAllByRole("option")).map((o) => o.textContent);
    expect(names.filter((n) => /^(free|rejected|taken)/.test(n ?? ""))).toHaveLength(1);
    fireEvent.click(screen.getByRole("option", { name: /^free/ }));
    click("Save");
    await waitFor(() => expect(mockApi.callsOf("put")[0]?.body).toEqual({ assessment_id: "free" }));
  });
});
