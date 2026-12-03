import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useCurrency", () => ({
  useCurrency: () => ({ fmtShort: (n: number) => `$${n}` }),
}));
// The picker is exercised by its own suite; here it only hands over a card.
vi.mock("@/components/CardPicker", () => ({
  default: ({
    label,
    onChange,
  }: {
    label: string;
    onChange: (v: { id: string; name: string; type: string } | null) => void;
  }) => (
    <div>
      <button onClick={() => onChange({ id: `${label}-id`, name: `${label} pick`, type: "X" })}>
        pick {label}
      </button>
      <button onClick={() => onChange(null)}>clear {label}</button>
    </div>
  ),
}));

import { mockApi } from "@/test/apiMock";
import { renderWithProviders } from "@/test/render";
import ApplicationRationalizationBoard from "./ApplicationRationalizationBoard";

const LIST = [
  { id: "a1", name: "FY27 cleanup", description: null, status: "active", target_savings: 1000,
    decision_count: 2, planned_savings_total: 400 },
  { id: "a2", name: "Old one", description: null, status: "archived", target_savings: null,
    decision_count: 0, planned_savings_total: 0 },
];

const DETAIL = {
  id: "a1",
  name: "FY27 cleanup",
  description: null,
  status: "active",
  target_savings: 1000,
  decisions: [
    { id: "d1", card: { id: "c1", name: "Fax gateway", type: "Application" },
      time_decision: "eliminate", successor: { id: "c2", name: "Email", type: "Application" },
      initiative: { id: "i1", name: "Decommission", type: "Initiative" }, annual_cost: 300,
      planned_savings: 250, rationale: "Nobody faxes", risk_note: "Legal hold", notes: "Q3",
      progress: 40 },
    { id: "d2", card: { id: "c3", name: "CRM", type: "Application" }, time_decision: "undecided",
      successor: null, initiative: null, annual_cost: null, planned_savings: null,
      rationale: null, risk_note: null, notes: "Check usage", progress: 0 },
  ],
  summary: { decision_count: 2, by_decision: { eliminate: 1 }, planned_savings_total: 400,
    target_savings: 1000 },
};

beforeEach(() => {
  mockApi.reset();
  mockApi.on("get", "/rationalization/assessments", LIST);
  mockApi.on("get", "/rationalization/assessments/a1", DETAIL);
  mockApi.on("get", "/rationalization/assessments/a9", { ...DETAIL, id: "a9", name: "Fresh",
    target_savings: null, decisions: [],
    summary: { decision_count: 0, by_decision: {}, planned_savings_total: 0,
      target_savings: null } });
  mockApi.on("post", "/rationalization/assessments", { id: "a9" });
  mockApi.on("post", "/rationalization/assessments/a1/decisions", {});
  mockApi.on("patch", /^\/rationalization\//, {});
  mockApi.on("delete", /^\/rationalization\//, {});
});

afterEach(() => vi.restoreAllMocks());

const dialogGone = () =>
  waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

async function openBoard(user: ReturnType<typeof renderWithProviders>["user"]) {
  await user.click(await screen.findByText("FY27 cleanup"));
  return screen.findByText("Fax gateway");
}

describe("ApplicationRationalizationBoard", () => {
  it("lists assessments, and says when there are none", async () => {
    const { unmount } = renderWithProviders(<ApplicationRationalizationBoard />);
    expect(await screen.findByText("FY27 cleanup")).toBeInTheDocument();
    expect(screen.getByText(/2 apps assessed/)).toHaveTextContent("Planned savings: $400");
    expect(screen.getByText("Archived")).toBeInTheDocument();
    unmount();

    mockApi.on("get", "/rationalization/assessments", []);
    renderWithProviders(<ApplicationRationalizationBoard />);
    expect(await screen.findByText(/No assessments yet/)).toBeInTheDocument();
  });

  it("creates an assessment and opens it", async () => {
    const { user } = renderWithProviders(<ApplicationRationalizationBoard />);
    await user.click(await screen.findByRole("button", { name: /New assessment/ }));
    let dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await dialogGone();

    await user.click(screen.getByRole("button", { name: /New assessment/ }));
    dialog = await screen.findByRole("dialog");
    // A blank name creates nothing.
    await user.click(within(dialog).getByRole("button", { name: "Create" }));
    expect(mockApi.calls.some((c) => c.method === "post")).toBe(false);
    await user.type(within(dialog).getByLabelText("Assessment name"), "Fresh");
    await user.type(within(dialog).getByLabelText("Target savings"), "5000");
    await user.click(within(dialog).getByRole("button", { name: "Create" }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "post",
        path: "/rationalization/assessments",
        body: { name: "Fresh", target_savings: 5000 },
      }),
    );
    expect(await screen.findByRole("heading", { name: "Fresh" })).toBeInTheDocument();
    // No target, no target tile.
    expect(screen.queryByText("Target savings")).not.toBeInTheDocument();
  });

  it("creates an assessment without a target", async () => {
    const { user } = renderWithProviders(<ApplicationRationalizationBoard />);
    await user.click(await screen.findByRole("button", { name: /New assessment/ }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Assessment name"), "Fresh");
    await user.click(within(dialog).getByRole("button", { name: "Create" }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "post",
        path: "/rationalization/assessments",
        body: { name: "Fresh", target_savings: null },
      }),
    );
  });

  it("deletes an assessment from the list only after confirmation", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValue(true);
    const { user } = renderWithProviders(<ApplicationRationalizationBoard />);
    const row = (await screen.findByText("Old one")).closest(".MuiPaper-root") as HTMLElement;
    await user.click(within(row).getByRole("button"));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Old one"));
    expect(mockApi.calls.some((c) => c.method === "delete")).toBe(false);
    await user.click(within(row).getByRole("button"));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual(
        expect.objectContaining({ method: "delete", path: "/rationalization/assessments/a2" }),
      ),
    );
    // Deleting from the list does not open it.
    expect(mockApi.calls.some((c) => c.path === "/rationalization/assessments/a2")).toBe(true);
    expect(screen.queryByText("Fax gateway")).not.toBeInTheDocument();
  });

  it("shows the board with metrics and each decision's details", async () => {
    const { user } = renderWithProviders(<ApplicationRationalizationBoard />);
    await openBoard(user);
    // 400 of the 1000 target, and the decision's own progress.
    expect(screen.getAllByText("40%")).toHaveLength(2);
    expect(screen.getByText("Nobody faxes")).toBeInTheDocument();
    expect(screen.getByText("Email")).toBeInTheDocument();
    expect(screen.getByText("Decommission").closest("a")).toHaveAttribute("href", "/cards/i1");
    expect(screen.getByText("$300")).toBeInTheDocument();
    expect(screen.getByText("$250")).toBeInTheDocument();
    expect(screen.getByText("Eliminate")).toBeInTheDocument();
    const crm = screen.getByText("CRM").closest("tr")!;
    expect(within(crm).getAllByText("—")).toHaveLength(4);
    // The note icon reveals risk and notes on hover.
    await user.hover(screen.getByText("warning"));
    expect(await screen.findByText("Legal hold")).toBeInTheDocument();
    expect(screen.getByText("Q3")).toBeInTheDocument();

    await user.click(screen.getByText("arrow_back"));
    expect(await screen.findByText("Old one")).toBeInTheDocument();
  });

  it("adds an application with a decision", async () => {
    const { user } = renderWithProviders(<ApplicationRationalizationBoard />);
    await openBoard(user);
    await user.click(screen.getByRole("button", { name: /Add application/ }));
    let dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Add" })).toBeDisabled();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await dialogGone();

    await user.click(screen.getByRole("button", { name: /Add application/ }));
    dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "pick Application" }));
    fireEvent.mouseDown(within(dialog).getByLabelText("Decision"));
    await user.click(await screen.findByRole("option", { name: "Invest" }));
    await user.click(within(dialog).getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "post",
        path: "/rationalization/assessments/a1/decisions",
        body: { card_id: "Application-id", time_decision: "invest" },
      }),
    );
    await dialogGone();
  });

  it("changes a decision inline and removes one after confirmation", async () => {
    vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValue(true);
    const { user } = renderWithProviders(<ApplicationRationalizationBoard />);
    await openBoard(user);
    const crm = screen.getByText("CRM").closest("tr")!;
    fireEvent.mouseDown(within(crm).getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: "Migrate" }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "patch",
        path: "/rationalization/decisions/d2",
        body: { time_decision: "migrate" },
      }),
    );

    const del = within(crm).getAllByRole("button").find((b) => b.textContent === "delete")!;
    await user.click(del);
    expect(mockApi.calls.some((c) => c.method === "delete")).toBe(false);
    await user.click(del);
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual(
        expect.objectContaining({ method: "delete", path: "/rationalization/decisions/d2" }),
      ),
    );
  });

  it("edits a decision's details", async () => {
    const { user } = renderWithProviders(<ApplicationRationalizationBoard />);
    await openBoard(user);
    const fax = screen.getByText("Fax gateway").closest("tr")!;
    await user.click(within(fax).getAllByRole("button").find((b) => b.textContent === "edit")!);
    let dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Fax gateway")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Annual cost")).toHaveValue(300);
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "patch",
        path: "/rationalization/decisions/d1",
        body: { successor_id: "c2", initiative_id: "i1", annual_cost: 300, planned_savings: 250,
          progress: 40, rationale: "Nobody faxes", risk_note: "Legal hold", notes: "Q3" },
      }),
    );
    await dialogGone();

    // A decision without a rationale offers to add one.
    const crm = screen.getByText("CRM").closest("tr")!;
    await user.click(within(crm).getByRole("button", { name: /Add rationale/ }));
    dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "pick Successor" }));
    await user.click(within(dialog).getByRole("button", { name: "pick Initiative" }));
    await user.type(within(dialog).getByLabelText("Annual cost"), "120");
    await user.type(within(dialog).getByLabelText("Planned savings"), "80");
    await user.clear(within(dialog).getByLabelText("Progress"));
    await user.type(within(dialog).getByLabelText("Progress"), "15");
    await user.type(within(dialog).getByLabelText("Rationale (why)"), "Duplicate");
    await user.type(within(dialog).getByLabelText("Risk note"), "Data");
    await user.clear(within(dialog).getByLabelText("Execution notes"));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "patch",
        path: "/rationalization/decisions/d2",
        body: { successor_id: "Successor-id", initiative_id: "Initiative-id", annual_cost: 120,
          planned_savings: 80, progress: 15, rationale: "Duplicate", risk_note: "Data",
          notes: null },
      }),
    );
    await dialogGone();

    await user.click(within(crm).getAllByRole("button").find((b) => b.textContent === "edit")!);
    dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await dialogGone();
  });

  it("edits the assessment and deletes it from the board", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const { user } = renderWithProviders(<ApplicationRationalizationBoard />);
    await openBoard(user);
    const header = screen.getByRole("heading", { name: "FY27 cleanup" }).parentElement!;
    const [, , edit, del] = within(header).getAllByRole("button");
    await user.click(edit);
    let dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await dialogGone();
    await user.click(edit);
    dialog = await screen.findByRole("dialog");
    await user.clear(within(dialog).getByLabelText("Assessment name"));
    // A blank name saves nothing.
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(mockApi.calls.some((c) => c.method === "patch")).toBe(false);
    await user.type(within(dialog).getByLabelText("Assessment name"), "Renamed");
    await user.clear(within(dialog).getByLabelText("Target savings"));
    fireEvent.mouseDown(within(dialog).getByLabelText("Status"));
    await user.click(await screen.findByRole("option", { name: "Completed" }));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "patch",
        path: "/rationalization/assessments/a1",
        body: { name: "Renamed", target_savings: null, status: "completed" },
      }),
    );
    await dialogGone();

    await user.click(del);
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual(
        expect.objectContaining({ method: "delete", path: "/rationalization/assessments/a1" }),
      ),
    );
    expect(await screen.findByText("Old one")).toBeInTheDocument();
  });
});
