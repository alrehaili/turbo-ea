import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));
vi.mock("@/components/CardPicker", () => import("@/test/govorgReports").then((m) => m.cardPickerModule()));
vi.mock("@/components/UserMultiSelect", () => import("@/test/govorgReports").then((m) => m.userPickerModule()));
vi.mock("@/features/reports/ReportShell", () => import("@/test/govorgReports").then((m) => m.reportShellModule()));
vi.mock("@/features/reports/MetricCard", () => import("@/test/govorgReports").then((m) => m.metricCardModule()));

import { mockApi } from "@/test/apiMock";
import { choose, field, press, say } from "@/test/govorgReports";
import { renderWithProviders } from "@/test/render";
import AlignmentAssessment from "./AlignmentAssessment";
import type { AssessmentRights, AssessmentSubject, BoardState, StoredAssessment } from "./types";

const PROJECT: AssessmentSubject = {
  kind: "project_alignment",
  card: { id: "p1", name: "Portal", type: "Project" },
  criteria: ["strategy_trace", "ownership"],
};
const PAIR: AssessmentSubject = {
  kind: "application_overlap",
  card: { id: "a1", name: "Old", type: "Application" },
  related: { id: "a2", name: "New", type: "Application" },
  criteria: ["ownership"],
};
const STORED: StoredAssessment = {
  id: "s1",
  title: "Portal check",
  scope: "All of it",
  as_of: "2026-11-01",
  status: "draft",
  created_by: null,
  reviewed_by: null,
  review_note: null,
  decided_by: null,
  decided_at: null,
  decision_note: null,
  items: [
    { id: "i1", criterion: "strategy_trace", result: "approved_exception", evidence: "Waiver 7" },
    { id: "i2", criterion: "ownership", result: "compliant", evidence: "Named owner" },
  ] as StoredAssessment["items"],
};
const NONE: AssessmentRights = { can_manage: false, can_review: false, can_approve: false };
const onChanged = vi.fn();
const open = (rights: Partial<AssessmentRights>, stored: StoredAssessment | null = null, subject = PROJECT, board?: BoardState) =>
  renderWithProviders(
    <AlignmentAssessment subject={subject} rights={{ ...NONE, ...rights }} stored={stored} board={board} onChanged={onChanged} />,
  );
const steps = () => screen.queryAllByRole("button").map((b) => b.textContent);
const save = () => screen.getByRole("button", { name: "Save" });

beforeEach(() => {
  mockApi.reset();
  onChanged.mockClear();
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T09:00:00Z") });
});
afterEach(() => void vi.useRealTimers());

describe("who is offered which step", () => {
  const all = { can_manage: true, can_review: true, can_approve: true };
  it.each([
    [null, [say("align.start")]],
    ["draft", ["Edit", say("align.submit")]],
    ["submitted", [say("align.review")]],
    ["reviewed", [say("align.decide")]],
    // A rejected project assessment is kept as it was decided.
    ["rejected", [say("align.newVersion")]],
    ["approved", [say("align.start")]],
    ["conditional", [say("align.start")]],
  ])("%s", (status, expected) => {
    open(all, status && { ...STORED, status });
    expect(steps()).toEqual(expected);
  });

  it("a rejected assessment of another kind is still corrected in place", () => {
    open(all, { ...STORED, status: "rejected" }, PAIR);
    expect(steps()).toEqual(["Edit", say("align.submit"), say("align.start")]);
  });

  it.each(["draft", "submitted", "reviewed", "rejected"])("a reader gets no step on %s", (status) => {
    open({}, { ...STORED, status });
    expect(steps()).toEqual([]);
  });
});

describe("a new assessment", () => {
  it("needs a scope, and evidence for a result that claims something", async () => {
    mockApi.on("post", "/architecture-assessments", { id: "made" });
    const { user } = open({ can_manage: true });
    expect(screen.getByText(say("align.noneYet"))).toBeInTheDocument();
    await press(user, say("align.start"));
    expect(field(say("align.name"))).toHaveValue(say("align.titleOf", { kind: say("kind.project_alignment"), name: "Portal" }));
    expect(save()).toBeDisabled();
    await user.type(field(say("assess.scope")), "Phase one");
    expect(save()).toBeEnabled();

    const result = screen.getAllByRole("combobox")[1];
    await user.click(result);
    // An exception is approved elsewhere and cannot be chosen here.
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(
      ["not_assessed", "compliant", "non_compliant", "not_applicable"].map((r) => say(`alignment.${r}`)),
    );
    await user.click(screen.getByRole("option", { name: say("alignment.non_compliant") }));
    expect(save()).toBeDisabled();
    await user.type(screen.getAllByLabelText(new RegExp(say("evidence")))[1], " No owner ");
    await user.click(save());

    await waitFor(() => expect(onChanged).toHaveBeenCalledWith("made"));
    expect(mockApi.callsOf("post")[0].body).toEqual({
      kind: "project_alignment",
      subject_card_id: "p1",
      title: say("align.titleOf", { kind: say("kind.project_alignment"), name: "Portal" }),
      scope: "Phase one",
      as_of: "2026-12-24",
      items: [
        { criterion: "strategy_trace", sort_order: 0, result: "not_assessed", evidence: null },
        { criterion: "ownership", sort_order: 1, result: "non_compliant", evidence: "No owner" },
      ],
    });
  });

  it("of two applications records both and the recommendation", async () => {
    mockApi.on("post", "/architecture-assessments", { id: "made" });
    const { user } = open({ can_manage: true }, null, PAIR);
    await press(user, say("align.start"));
    await user.type(field(say("assess.scope")), "Both");
    await choose(user, say("recommendation"), say("recommendationOf.consolidate"));
    await user.click(save());
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(mockApi.callsOf("post")[0].body).toMatchObject({ subject_card_id: "a1", related_card_id: "a2", recommendation: "consolidate" });
  });

  it("starts afresh after a decision instead of changing the decided one", async () => {
    mockApi.on("post", "/architecture-assessments", { id: "second" });
    const { user } = open({ can_manage: true }, { ...STORED, status: "approved" });
    await press(user, say("align.start"));
    expect(field(say("assess.scope"))).toHaveValue("");
    await user.type(field(say("assess.scope")), "Again");
    await user.click(save());
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith("second"));
    expect(mockApi.callsOf("patch")).toEqual([]);
  });

  it("keeps what was typed when the server refuses it", async () => {
    mockApi.fail("post", "/architecture-assessments", 422, { code: "no_trace" });
    const { user } = open({ can_manage: true });
    await press(user, say("align.start"));
    await user.type(field(say("assess.scope")), "Kept");
    await user.click(save());
    expect(await screen.findByRole("alert")).toHaveTextContent(say("error.no_trace"));
    expect(field(say("assess.scope"))).toHaveValue("Kept");
    await press(user, "Cancel");
    expect(steps()).toEqual([say("align.start")]);
  });
});

describe("changing a draft", () => {
  it("sends the changed answers only, and drops an exception with its result", async () => {
    mockApi.on("patch", /^\/architecture-assessments\//, {});
    mockApi.on("post", /items$/, {});
    const stored = { ...STORED, items: STORED.items?.slice(0, 1) };
    const { user } = open({ can_manage: true }, stored);
    await press(user, "Edit");
    const [first] = screen.getAllByRole("combobox");
    await user.click(first);
    await user.click(screen.getByRole("option", { name: say("alignment.compliant") }));
    await user.click(save());
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith("s1"));
    expect(mockApi.callsOf("patch").map((c) => [c.path, c.body])).toEqual([
      ["/architecture-assessments/s1", { title: "Portal check", scope: "All of it", as_of: "2026-11-01" }],
      ["/architecture-assessments/s1/items/i1", { result: "compliant", evidence: "Waiver 7", exception_id: null }],
    ]);
    expect(mockApi.callsOf("post").map((c) => [c.path, c.body])).toEqual([
      ["/architecture-assessments/s1/items", { criterion: "ownership", sort_order: 1, result: "not_assessed", evidence: null }],
    ]);
  });

  it("keeps the exception when only its evidence changed", async () => {
    mockApi.on("patch", /^\/architecture-assessments\//, {});
    const { user } = open({ can_manage: true }, STORED);
    await press(user, "Edit");
    await user.type(screen.getAllByLabelText(new RegExp(say("evidence")))[0], "b");
    await user.click(save());
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(mockApi.callsOf("patch").slice(1).map((c) => c.body)).toEqual([{ result: "approved_exception", evidence: "Waiver 7b" }]);
    expect(mockApi.callsOf("post")).toEqual([]);
  });
});

describe("the governed steps", () => {
  it.each([
    ["submit", "draft", "can_manage", null, {}],
    ["review", "submitted", "can_review", "return", { decision: "return", note: null }],
    ["decide", "reviewed", "can_approve", "assessmentStatus.conditional", { decision: "conditional", note: null }],
  ])("%s", async (step, status, right, choice, body) => {
    mockApi.on("post", `/architecture-assessments/s1/${step}`, {});
    const { user } = open({ [right]: true }, { ...STORED, status });
    await press(user, say(`align.${step}`));
    expect(screen.getByText(say(`align.${step}Help`))).toBeInTheDocument();
    if (choice) await choose(user, say("decision"), say(choice));
    await press(user, say(`align.${step}`));
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith("s1"));
    expect(mockApi.callsOf("post").map((c) => c.body)).toEqual([body]);
  });
});

it("shows the record: answers, the reviewer's note and who decided", () => {
  open({}, {
    ...STORED,
    status: "conditional",
    recommendation: "reuse",
    review_note: "Read twice",
    decided_by: { id: "u", display_name: "Approver" },
    decided_at: "2026-12-01T00:00:00Z",
    decision_note: "Close the open point",
  });
  for (const text of [
    "Portal check",
    "All of it",
    say("assessmentStatus.conditional"),
    say("alignment.approved_exception"),
    "Waiver 7",
    `${say("recommendation")}: ${say("recommendationOf.reuse")}`,
    `${say("reviewNote")}: Read twice`,
    `${say("decidedBy")}: Approver · 01 Dec 2026 · Close the open point`,
  ])
    expect(screen.getByText(text)).toBeInTheDocument();
});

describe("the board and a project assessment", () => {
  const all = { can_manage: true, can_review: true, can_approve: true };
  const BOARD: BoardState = { active: true, withheld: false, decision: null, open: null, can_raise: true };
  const OPEN = { id: "r7", title: "Portal review", status: "scheduled", decision_date: null, reason: null };

  it("the board decides it while the connected workflow is on", () => {
    open(all, { ...STORED, status: "reviewed" }, PROJECT, BOARD);
    expect(steps()).toEqual([say("align.raiseReview")]);
    expect(screen.getByTestId("board-of-assessment")).toHaveTextContent(say("align.byBoard"));
  });

  it("the page keeps its own decision while the workflow is off", () => {
    open(all, { ...STORED, status: "reviewed" }, PROJECT, { ...BOARD, active: false });
    expect(steps()).toEqual([say("align.decide")]);
    expect(screen.queryByTestId("board-of-assessment")).toBeNull();
  });

  it("a linked assessment is left to its review, and is not sent twice", () => {
    open(all, { ...STORED, status: "reviewed", review_id: "r7" }, PROJECT, { ...BOARD, active: false, open: OPEN });
    expect(steps()).toEqual([]);
    expect(screen.getByRole("link", { name: "Portal review" })).toHaveAttribute("href", "/arb?review=r7");
  });

  it("raises a review with the assessment", async () => {
    mockApi.on("post", "/arb", { id: "r8" });
    const { user } = open(all, { ...STORED, status: "reviewed" }, PROJECT, BOARD);
    await press(user, say("align.raiseReview"));
    await waitFor(() =>
      expect(mockApi.callsOf("post", "/arb").map((c) => c.body)).toEqual([
        { title: "Portal check", subject_card_id: "p1", assessment_id: "s1" },
      ]),
    );
  });

  it("links the open review instead of raising a second one, and says why not", async () => {
    mockApi.fail("put", "/arb/r7/assessment", 409, { code: "assessment_taken" });
    const { user } = open(all, { ...STORED, status: "submitted" }, PROJECT, { ...BOARD, open: OPEN });
    await press(user, say("align.linkReview"));
    expect(await screen.findByText(say("error.assessment_taken"))).toBeInTheDocument();
    expect(mockApi.callsOf("put")[0].body).toEqual({ assessment_id: "s1" });
    expect(mockApi.callsOf("post")).toEqual([]);
  });

  it("starts a new version of a rejected one and opens it", async () => {
    mockApi.on("post", "/architecture-assessments/s1/new-version", { id: "s9" });
    const { user } = open(all, { ...STORED, status: "rejected" });
    await press(user, say("align.newVersion"));
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith("s9"));
  });
});

describe("an approved exception as the answer", () => {
  const card = (id: string, type = "Application") => ({ id, name: id, type });
  const waiver = (id: string, over: object = {}) => ({
    id,
    card: card(`card-${id}`),
    product: card("Java 8", "TechnologyProduct"),
    initiative: null,
    status: "approved",
    expiry_date: "2027-06-30",
    ...over,
  });

  it("offers only an approved one that is valid and not another project's, and sends its card", async () => {
    mockApi.on("get", "/tech-standards/exceptions", [
      waiver("w1", { initiative: card("p1", "Project") }),
      waiver("expired", { expiry_date: "2026-10-31" }),
      waiver("asked", { status: "requested" }),
      waiver("other", { initiative: card("p2", "Project") }),
      waiver("no-card", { card: null }),
    ]);
    mockApi.on("patch", /^\/architecture-assessments\//, {});
    const { user } = open({ can_manage: true }, STORED);
    await press(user, "Edit");
    const boxes = () => screen.getAllByRole("combobox");
    // The first answer is an exception already, so it asks which one: result, exception, result.
    await waitFor(() => expect(boxes()).toHaveLength(3));
    await user.click(boxes()[2]);
    await user.click(screen.getByRole("option", { name: say("alignment.approved_exception") }));
    expect(save()).toBeDisabled();
    for (const at of [1, 3]) {
      await user.click(boxes()[at]);
      expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["card-w1 · Java 8 · 30 Jun 2027"]);
      await user.click(screen.getByRole("option"));
    }
    await user.click(save());
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith("s1"));
    expect(mockApi.callsOf("patch", "/architecture-assessments/s1/items/i2")[0].body).toEqual({
      result: "approved_exception",
      evidence: "Named owner",
      exception_id: "w1",
      card_id: "card-w1",
    });
  });
});
