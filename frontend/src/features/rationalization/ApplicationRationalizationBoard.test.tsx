/** Application Rationalization: one page with the portfolio and the assessments. */
import { screen, waitFor, within } from "@testing-library/react";
import { useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));
vi.mock("@/components/CardPicker", () => import("@/test/govorgReports").then((m) => m.cardPickerModule()));
vi.mock("@/features/reports/MetricCard", () => import("@/test/govorgReports").then((m) => m.metricCardModule()));
const exportXlsx = vi.hoisted(() => vi.fn());
vi.mock("@/features/reports/reportExport", () => ({ exportReportToXlsx: exportXlsx }));

import { setSemanticProfile } from "@/lib/semantics";
import { mockApi } from "@/test/apiMock";
import { field, metrics, payload, press, tables, withGovorgMetamodel } from "@/test/govorgReports";
import { makeUser, renderWithProviders } from "@/test/render";
import ApplicationRationalizationBoard from "./ApplicationRationalizationBoard";

const decision = (over: Record<string, unknown>) => ({
  successor: null,
  initiative: null,
  annual_cost: null,
  cost_basis: null,
  cost_visible: true,
  planned_savings: null,
  business_fit: null,
  technical_fit: null,
  proposal: null,
  rationale: null,
  risk_note: null,
  notes: null,
  progress: 0,
  ...over,
});
const DETAIL = {
  id: "a1",
  name: "FY27 cleanup",
  description: "Systems nobody owns",
  status: "active",
  target_savings: 1000,
  created_at: null,
  may_delete: true,
  next_statuses: ["completed", "archived"],
  decisions: [
    decision({
      id: "d1",
      card: { id: "c1", name: "Fax gateway", type: "Application" },
      time_decision: "eliminate",
      successor: { id: "c2", name: "Email", type: "Application", archived: true },
      annual_cost: 300,
      cost_basis: "actual",
      planned_savings: 250,
      business_fit: 2,
      technical_fit: 1,
      proposal: "eliminate",
      rationale: "Nobody faxes",
      progress: 40,
    }),
    decision({
      id: "d2",
      card: { id: "c3", name: "CRM", type: "Application" },
      time_decision: "undecided",
      annual_cost: 900,
      rationale: "Keep for now",
    }),
  ],
  summary: { decision_count: 2, by_decision: { eliminate: 1 }, planned_savings_total: 250, target_savings: 1000 },
};
const LIST = [
  { ...DETAIL, decision_count: 2, planned_savings_total: 250 },
  { ...DETAIL, id: "a2", name: "Old one", status: "archived", decision_count: 0, planned_savings_total: null },
];
const VIEW = { "rationalization.view": true, "costs.view": true };
const MANAGE = { ...VIEW, "rationalization.manage": true };
const ONE = "/rationalization/assessments/a1";

function Address() {
  const { pathname, search } = useLocation();
  return <output data-testid="address">{pathname + search}</output>;
}
const show = (route: string, permissions: Record<string, boolean> = MANAGE) =>
  renderWithProviders(
    <>
      <ApplicationRationalizationBoard />
      <Address />
    </>,
    { route, user: makeUser({ role: "member", permissions }) },
  );
const address = () => screen.getByTestId("address").textContent;
const openBoard = async (permissions?: Record<string, boolean>) => {
  const view = show("/rationalization?assessment=a1", permissions);
  await screen.findByRole("heading", { name: "FY27 cleanup" });
  return view;
};
const apps = () => tables()[0].slice(1).map((row) => row[0]);

beforeEach(() => {
  mockApi.reset();
  mockApi.on("get", "/settings/currency", { currency: "USD" });
  mockApi.on("get", "/rationalization/assessments", LIST);
  mockApi.on("get", ONE, DETAIL);
  mockApi.on("get", /^\/rationalization\/portfolio/, payload("time"));
  mockApi.on("patch", /./, { ...DETAIL, cards_updated: 1 });
  mockApi.on("post", /./, { id: "a9" });
  mockApi.on("delete", /./, undefined);
  withGovorgMetamodel();
  setSemanticProfile("govorg");
  exportXlsx.mockClear();
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(() => {
  setSemanticProfile("default");
  vi.restoreAllMocks();
});

describe("the page", () => {
  it("opens on the portfolio, and keeps the chosen tab in the address", async () => {
    const { user } = show("/rationalization");
    expect(await screen.findByText("Legacy Permit System", { selector: "td *" })).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Assessments" }));
    expect(await screen.findByRole("link", { name: "Old one" })).toBeInTheDocument();
    expect(address()).toBe("/rationalization?tab=assessments");
  });

  it("lists the number of users: 0 is a count, none is not recorded", async () => {
    show("/rationalization");
    await screen.findByText("Archive add", { selector: "td *" });
    const [head, ...rows] = tables()[0];
    const users = (name: string) => rows.find((r) => r[0].startsWith(name))?.[head.indexOf("Users")];
    expect(users("Archive add")).toBe("0");
    expect(users("Archive both")).toBe("Not recorded");
  });

  it("shows only the assessments where no fit is scored", async () => {
    setSemanticProfile("default");
    show("/rationalization");
    expect(await screen.findByRole("link", { name: "FY27 cleanup" })).toBeInTheDocument();
    expect(screen.queryByRole("tab")).toBeNull();
    expect(mockApi.callsOf("get", /portfolio/)).toHaveLength(0);
  });

  it("opens the assessment a link names, and goes back to the list", async () => {
    const { user } = await openBoard();
    await user.click(screen.getByRole("link", { name: "Back" }));
    expect(await screen.findByRole("link", { name: "Old one" })).toBeInTheDocument();
  });
});

describe("the list", () => {
  it("says that an amount is hidden instead of showing 0", async () => {
    show("/rationalization?tab=assessments");
    const link = await screen.findByRole("link", { name: "Old one" });
    expect(link).toHaveAttribute("href", "/rationalization?assessment=a2");
    expect(link.parentElement?.textContent).toContain("Not visible to you");
  });

  it("creates an assessment and opens it", async () => {
    mockApi.on("get", "/rationalization/assessments/a9", { ...DETAIL, id: "a9", name: "New" });
    const { user } = show("/rationalization?tab=assessments");
    await user.click(await screen.findByRole("button", { name: /New assessment/ }));
    await user.type(field("Assessment name"), " New ");
    await user.type(field("Description"), "Why");
    await user.type(field("Target savings"), "-5");
    expect(screen.getByRole("button", { name: "Create" })).toBeDisabled();
    await user.clear(field("Target savings"));
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(await screen.findByRole("heading", { name: "New" })).toBeInTheDocument();
    expect(mockApi.callsOf("post")[0].body).toEqual({ name: "New", description: "Why", target_savings: null });
  });

  it("offers a viewer no way to create one", async () => {
    show("/rationalization?tab=assessments", VIEW);
    await screen.findByRole("link", { name: "Old one" });
    expect(screen.queryByRole("button", { name: /New assessment/ })).toBeNull();
  });
});

describe("the portfolio", () => {
  it("adds an application to an open assessment and reads the list again", async () => {
    const { user } = show("/rationalization");
    const add = await screen.findAllByRole("button", { name: "Add to assessment" });
    const before = mockApi.callsOf("get", /portfolio/).length;
    await user.click(add[0]);
    const dialog = await screen.findByRole("dialog");
    const confirm = within(dialog).getByRole("button", { name: "Add" });
    // The archived one is not offered, so the only open one is chosen.
    await waitFor(() => expect(confirm).toBeEnabled());
    await user.click(confirm);
    await waitFor(() => expect(mockApi.callsOf("get", /portfolio/).length).toBe(before + 1));
    expect(mockApi.callsOf("post")[0].path).toBe(`${ONE}/decisions`);
    expect(mockApi.callsOf("post")[0].body).toMatchObject({ time_decision: "undecided" });
  });

  it("sends the chosen limits and exports what it shows", async () => {
    const { user } = show("/rationalization", VIEW);
    await screen.findByText("Legacy Permit System", { selector: "td *" });
    expect(screen.queryByRole("button", { name: "Add to assessment" })).toBeNull();
    expect(screen.getByRole("link", { name: "FY27 cleanup" })).toHaveAttribute("href", "/rationalization?assessment=as-1");
    await press(user, "Export");
    await waitFor(() => expect(exportXlsx).toHaveBeenCalled());
    expect(exportXlsx.mock.calls[0][0].sheets[0].name).toBe("Portfolio");
    await user.click(field("High from"));
    await user.click(await screen.findByRole("option", { name: "3" }));
    await waitFor(() =>
      expect(mockApi.callsOf("get", /portfolio/).at(-1)?.path).toBe("/rationalization/portfolio?low_max=2&high_min=3"),
    );
  });
});

describe("an assessment", () => {
  it("shows each application with its cost, basis and proposal", async () => {
    await openBoard();
    expect(screen.getByText("Systems nobody owns")).toBeInTheDocument();
    const fax = tables()[0].find((row) => row[0].startsWith("Fax gateway")) ?? [];
    expect(fax[1]).toContain("Business 2 · Technical 1");
    expect(fax[3]).toBe("EmailArchived");
    expect(fax[5]).toBe("$300Actual");
    expect(fax[6]).toBe("$250");
    expect(metrics().some((m) => m.startsWith("Target savings") && m.endsWith("(25%)"))).toBe(true);
  });

  it("searches, filters and sorts, with unknown values last", async () => {
    const { user } = await openBoard();
    expect(apps().map((a) => a.slice(0, 3))).toEqual(["CRM", "Fax"]);
    await user.click(screen.getByRole("button", { name: "Annual cost" }));
    expect(apps()[0]).toContain("Fax");
    await user.click(screen.getByRole("button", { name: "Annual cost" }));
    expect(apps()[0]).toContain("CRM");
    for (const _ of [1, 2]) {
      await user.click(screen.getByRole("button", { name: "Planned savings" }));
      expect(apps()[0]).toContain("Fax");
    }
    await user.type(screen.getByRole("searchbox"), "faxes");
    expect(apps()).toHaveLength(1);
    await user.clear(screen.getByRole("searchbox"));
    await user.click(field("Decision"));
    await user.click(await screen.findByRole("option", { name: "Undecided" }));
    expect(apps()[0]).toContain("CRM");
    expect(apps()).toHaveLength(1);
    await press(user, "Export");
    await waitFor(() => expect(exportXlsx).toHaveBeenCalled());
    expect(exportXlsx.mock.calls[0][0].sheets[0].rows).toEqual([expect.objectContaining({ colApp: "CRM", colAnnualCost: 900 })]);
  });

  it("gives a viewer nothing to press that would be refused", async () => {
    await openBoard(VIEW);
    for (const name of [/Add application/, /Complete/, /Archive$/, /Edit/, /Remove/, /Delete/]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    expect(screen.queryByRole("combobox", { name: /Decision on/ })).toBeNull();
    expect(screen.getByRole("button", { name: "History" })).toBeInTheDocument();
  });

  it("stores a decision, and says why one was refused", async () => {
    const { user } = await openBoard();
    await user.click(screen.getByRole("combobox", { name: "Decision on CRM" }));
    await user.click(await screen.findByRole("option", { name: "Invest" }));
    await waitFor(() => expect(mockApi.callsOf("patch")).toHaveLength(1));
    expect(mockApi.callsOf("patch")[0]).toMatchObject({
      path: "/rationalization/decisions/d2",
      body: { time_decision: "invest" },
    });
    mockApi.fail("delete", /./, 409, { code: "named_by_benefit", message: "x" });
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Remove" })[0]).toBeEnabled());
    await user.click(screen.getAllByRole("button", { name: "Remove" })[0]);
    expect(await screen.findByRole("alert")).toHaveTextContent(/A benefit in the register/);
  });

  it("completes only after the person agrees, and names the cards it could not write", async () => {
    vi.mocked(window.confirm).mockReturnValueOnce(false);
    const { user } = await openBoard();
    await user.click(screen.getByRole("button", { name: "Complete" }));
    expect(mockApi.callsOf("patch")).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Complete" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("1 card was updated");
    expect(mockApi.callsOf("patch")[0].body).toEqual({ status: "completed" });
    mockApi.fail("patch", /./, 403, { code: "cannot_edit_cards", message: "x", cards: "CRM" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Complete" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Complete" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/you cannot edit: CRM/));
  });

  it("is locked once closed, and can be reopened", async () => {
    mockApi.on("get", ONE, { ...DETAIL, status: "completed", next_statuses: ["active"] });
    const { user } = await openBoard();
    expect(screen.getByRole("alert")).toHaveTextContent(/closed/);
    expect(screen.queryByRole("button", { name: /Add application/ })).toBeNull();
    expect(screen.queryByRole("combobox", { name: /Decision on/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete assessment" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Reopen" }));
    await waitFor(() => expect(mockApi.callsOf("patch")[0].body).toEqual({ status: "active" }));
  });

  it("deletes a draft of one's own and returns to the list", async () => {
    mockApi.on("get", ONE, { ...DETAIL, status: "draft", next_statuses: ["active"] });
    const { user } = await openBoard();
    await user.click(screen.getByRole("button", { name: "Delete assessment" }));
    await waitFor(() => expect(address()).toBe("/rationalization?tab=assessments"));
    expect(mockApi.callsOf("delete")[0].path).toBe(ONE);
  });

  it("reads the history in words", async () => {
    mockApi.on("get", `${ONE}/history`, [
      {
        id: "h1",
        action: "decision_updated",
        card: { id: "c3", name: "CRM", type: "Application" },
        changes: { time_decision: { old: "undecided", new: "invest" }, notes: {} },
        user_display_name: "Test User",
        occurred_at: "2026-12-28T08:00:00Z",
      },
    ]);
    const { user } = await openBoard();
    await user.click(screen.getByRole("button", { name: "History" }));
    const entry = await screen.findByTestId("history-entry");
    expect(entry).toHaveTextContent("Decision changed · CRM");
    expect(entry).toHaveTextContent(/Undecided.*Invest/);
    expect(entry).toHaveTextContent("Execution notes: changed");
    expect(entry).toHaveTextContent("Test User");
  });
});

describe("the details of a decision", () => {
  const edit = async (permissions?: Record<string, boolean>) => {
    const { user } = await openBoard(permissions);
    await user.click(screen.getAllByRole("button", { name: "Edit" })[1]);
    return { user, dialog: await screen.findByRole("dialog") };
  };

  it("reads the cost from the card and does not ask for it", async () => {
    const { user, dialog } = await edit();
    expect(within(dialog).getByTestId("card-facts")).toHaveTextContent("Annual cost: $300 (Actual)");
    expect(within(dialog).getByRole("link", { name: "Open the card" })).toHaveAttribute("href", "/cards/c1");
    expect(within(dialog).queryByRole("spinbutton", { name: "Annual cost" })).toBeNull();
    await user.clear(field("Planned savings"));
    await user.type(field("Planned savings"), "120");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mockApi.callsOf("patch")[0].body).toEqual({
      successor_id: "c2",
      initiative_id: null,
      planned_savings: 120,
      progress: 40,
      rationale: "Nobody faxes",
      risk_note: null,
      notes: null,
    });
  });

  it("leaves a hidden amount alone", async () => {
    mockApi.on("get", ONE, {
      ...DETAIL,
      decisions: DETAIL.decisions.map((d) => ({ ...d, cost_visible: false, annual_cost: null, planned_savings: null })),
    });
    const { user, dialog } = await edit();
    expect(within(dialog).queryByLabelText("Planned savings")).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mockApi.callsOf("patch")).toHaveLength(1));
    expect(mockApi.callsOf("patch")[0].body).not.toHaveProperty("planned_savings");
  });

  it("keeps the dialog open and says why a save was refused", async () => {
    mockApi.fail("patch", /./, 422, { code: "own_successor", message: "x" });
    const { user, dialog } = await edit();
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("An application cannot be its own successor.");
  });
});
