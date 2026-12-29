import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
const saveBlob = vi.hoisted(() => vi.fn());
vi.mock("@/lib/fileDownload", async (actual) => ({ ...(await actual<object>()), saveBlob }));

import { mockApi } from "@/test/apiMock";
import { makeUser, renderWithProviders } from "@/test/render";
import type { CollectionAssignment, CollectionRoundDetail } from "@/types";
import CollectionRoundPage from "./CollectionRoundPage";
import CollectionRoundsPage from "./CollectionRoundsPage";
import { departmentFileName } from "./dataCollection";

const LIST = "/data-collection/rounds";
const ONE = `${LIST}/r1`;
const FINANCE: CollectionAssignment = {
  id: "a1",
  unit: { id: "u1", name: "Finance" },
  type_keys: ["Application", "Interface"],
  content: "current",
  include_unowned: true,
  contact: { id: "p1", display_name: "Sam" },
  contact_name: null,
  status: "draft",
  comment: null,
  days_late: 0,
  file_name: null,
  returned_at: null,
  created: null,
  updated: null,
};
const HEALTH: CollectionAssignment = {
  ...FINANCE,
  id: "a2",
  unit: { id: "u2", name: "Health" },
  type_keys: ["Gone"],
  content: "blank",
  include_unowned: false,
  contact: null,
  contact_name: "A colleague",
  status: "sent",
  days_late: 4,
};
const RETURNED: CollectionAssignment = {
  ...FINANCE,
  id: "a3",
  unit: { id: "u3", name: "Legal" },
  status: "returned",
  file_name: "legal.xlsx",
};
const ROUND: CollectionRoundDetail = {
  id: "r1",
  name: "Yearly",
  message: "Please answer",
  due_date: "2027-03-31",
  created_at: "2026-12-24T00:00:00Z",
  assignments: [FINANCE, HEALTH],
  ownable_types: ["Application"],
};
const TYPES = [
  { key: "Application", label: "Application", category: "Apps", sort_order: 1 },
  { key: "Interface", label: "Interface", category: "Apps", sort_order: 2 },
  { key: "OrganizationalUnit", label: "Unit", category: "Business", sort_order: 3 },
];

const page = (at = "/admin/data-collection/r1", permissions: Record<string, boolean> = { "*": true }) =>
  renderWithProviders(
    <Routes>
      <Route path="/admin/data-collection" element={<CollectionRoundsPage />} />
      <Route path="/admin/data-collection/:id" element={<CollectionRoundPage />} />
    </Routes>,
    { route: at, user: makeUser({ permissions }) },
  );
const button = (name: string) => screen.getByRole("button", { name });
const row = async (name: string) =>
  (await screen.findByRole("rowheader", { name })).closest("tr") as HTMLElement;

beforeEach(() => {
  mockApi.reset();
  saveBlob.mockClear();
  mockApi.on("get", "/metamodel/types", TYPES);
  mockApi.on("get", "/metamodel/relation-types", []);
  mockApi.on("get", "/metamodel/categories", []);
  mockApi.on("get", "/users", [{ id: "p1", display_name: "Sam", email: "sam@example.com" }]);
  mockApi.on("get", /^\/cards/, { items: [{ id: "u9", name: "Legal", type: "OrganizationalUnit" }], total: 1 });
  mockApi.on("get", LIST, [{ ...ROUND, assignments: 2, late: 1 }]);
  mockApi.on("get", ONE, ROUND);
  mockApi.on("get", `${ONE}/progress`, [
    { assignment_id: "a1", cards: 7, drafts: 2, submitted: 5, ready: 4 },
  ]);
});

describe("rounds", () => {
  it("lists them and opens one", async () => {
    const { user } = page("/admin/data-collection");
    const entry = await screen.findByRole("button", { name: /Yearly/ });
    expect(entry).toHaveTextContent("2 assignments · 1 late");
    await user.click(entry);
    expect(await screen.findByRole("heading", { name: "Yearly" })).toBeInTheDocument();
  });

  it("says when there is none, and when the list fails", async () => {
    mockApi.on("get", LIST, []);
    const { unmount } = page("/admin/data-collection");
    expect(await screen.findByText(/There is no round yet/)).toBeInTheDocument();
    unmount();
    mockApi.on("get", LIST, () => Promise.reject(new Error("No answer")));
    page("/admin/data-collection");
    expect(await screen.findByText("No answer")).toBeInTheDocument();
  });

  it("needs a name and a date, and cannot be created without", async () => {
    const { user } = page("/admin/data-collection");
    await user.click(await screen.findByRole("button", { name: /New round/ }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByRole("textbox", { name: /^Name/ }), "Next");
    expect(within(dialog).getByRole("button", { name: "Create" })).toBeDisabled();
  });
});

describe("a round", () => {
  it("shows what each department is asked", async () => {
    page();
    const finance = await row("Finance");
    await waitFor(() => expect(finance).toHaveTextContent("Application, Interface"));
    expect(finance).toHaveTextContent("Current data");
    expect(finance).toHaveTextContent("Sam");
    expect(finance).toHaveTextContent("Draft");
    const health = await row("Health");
    // A building block that no longer exists keeps its key.
    expect(health).toHaveTextContent("GoneBlankA colleagueSent4 days late");
    expect(screen.getByText("Please answer")).toBeInTheDocument();
  });

  it("changes and removes a draft only", async () => {
    page();
    await row("Finance");
    expect(button("Edit Finance")).toBeInTheDocument();
    expect(button("Remove Finance")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit Health" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove Health" })).toBeNull();
  });

  it("removes a department after a confirmation", async () => {
    mockApi.on("delete", "/data-collection/assignments/a1", undefined);
    const { user } = page();
    await row("Finance");
    await user.click(button("Remove Finance"));
    expect(mockApi.callsOf("delete")).toHaveLength(0);
    mockApi.on("get", ONE, { ...ROUND, assignments: [] });
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("No department has been added to this round.")).toBeInTheDocument();
  });

  it("deletes the round and returns to the list", async () => {
    mockApi.on("delete", ONE, undefined);
    const { user } = page();
    await row("Finance");
    await user.click(button("Delete"));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));
    expect(await screen.findByRole("heading", { name: "Data collection" })).toBeInTheDocument();
  });

  it("changes the round", async () => {
    mockApi.on("patch", ONE, undefined);
    const { user } = page();
    await row("Finance");
    await user.click(button("Edit"));
    const name = within(screen.getByRole("dialog")).getByRole("textbox", { name: /^Name/ });
    await user.clear(name);
    await user.type(name, "Second");
    mockApi.on("get", ONE, { ...ROUND, name: "Second" });
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("heading", { name: "Second" })).toBeInTheDocument();
    expect(mockApi.callsOf("patch")[0].body).toEqual({
      name: "Second",
      due_date: "2027-03-31",
      message: "Please answer",
    });
  });
});

describe("the file", () => {
  const answer = () =>
    new Response("bytes", { headers: { "Content-Disposition": 'attachment; filename="c.xlsx"' } });

  it("leaves costs out unless they are chosen", async () => {
    mockApi.on("getRaw", /./, answer);
    const { user } = page();
    await row("Finance");
    await user.click(button("Download the file of Finance"));
    await user.click(button("Download"));
    await waitFor(() => expect(saveBlob).toHaveBeenCalledWith(expect.anything(), "c_Finance.xlsx"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(button("Download the file of Finance"));
    await user.click(screen.getByRole("combobox", { name: /Costs/ }));
    await user.click(await screen.findByRole("option", { name: "Include" }));
    await user.click(button("Download"));
    await waitFor(() => expect(saveBlob).toHaveBeenCalledTimes(2));
    expect(mockApi.callsOf("getRaw").map((c) => c.path)).toEqual([
      "/data-collection/assignments/a1/file?lang=en&include_costs=false",
      "/data-collection/assignments/a1/file?lang=en&include_costs=true",
    ]);
  });

  it("does not offer costs to a person who may not see them", async () => {
    mockApi.on("getRaw", /./, answer);
    const { user } = page(undefined, { "collections.manage": true, "inventory.export": true });
    await row("Finance");
    await user.click(button("Download the file of Finance"));
    expect(screen.queryByRole("combobox", { name: /Costs/ })).toBeNull();
    await user.click(button("Download"));
    await waitFor(() => expect(saveBlob).toHaveBeenCalled());
    expect(mockApi.callsOf("getRaw")[0].path).toContain("include_costs=false");
  });

  it("is not offered without the right to export", async () => {
    page(undefined, { "collections.manage": true });
    await row("Finance");
    expect(screen.queryByRole("button", { name: /Download/ })).toBeNull();
  });
});

describe("asking a department", () => {
  it("adds one with its building blocks", async () => {
    mockApi.on("post", `${ONE}/assignments`, FINANCE);
    const { user } = page();
    await row("Finance");
    await user.click(screen.getByRole("button", { name: /Add department/ }));
    const dialog = screen.getByRole("dialog");
    const add = within(dialog).getByRole("button", { name: "Add" });
    expect(add).toBeDisabled();
    await user.click(within(dialog).getByRole("combobox", { name: "Department" }));
    await user.click(await screen.findByRole("option", { name: /Legal/ }));
    expect(add).toBeDisabled();
    await user.click(within(dialog).getByRole("combobox", { name: "Building blocks" }));
    await user.click(await screen.findByRole("option", { name: "Application" }));
    // A unit can own applications: nothing to ask about the others.
    expect(within(dialog).queryByRole("checkbox")).toBeNull();
    await user.click(screen.getByRole("option", { name: "Interface" }));
    await user.keyboard("{Escape}");
    await user.click(await within(dialog).findByRole("checkbox", { name: "Include all their cards" }));
    await user.type(within(dialog).getByRole("textbox", { name: "Name of a contact without an account" }), " Lee ");
    await user.click(add);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mockApi.callsOf("post")[0].body).toEqual({
      unit_card_id: "u9",
      type_keys: ["Application", "Interface"],
      content: "current",
      include_unowned: true,
      contact_user_id: null,
      contact_name: "Lee",
    });
  });

  it("changes one, and a blank file asks for no other cards", async () => {
    mockApi.on("patch", "/data-collection/assignments/a1", FINANCE);
    const { user } = page();
    await row("Finance");
    await user.click(button("Edit Finance"));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).queryByRole("combobox", { name: "Department" })).toBeNull();
    expect(within(dialog).getByRole("checkbox")).toBeChecked();
    await user.click(within(dialog).getByRole("combobox", { name: "File content" }));
    await user.click(await screen.findByRole("option", { name: "Blank" }));
    expect(within(dialog).queryByRole("checkbox")).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mockApi.callsOf("patch")[0].body).toEqual({
      type_keys: ["Application", "Interface"],
      content: "blank",
      include_unowned: false,
      contact_user_id: "p1",
      contact_name: null,
    });
  });

  it("stays open and says why it was refused", async () => {
    mockApi.on("patch", "/data-collection/assignments/a1", () => Promise.reject(new Error("Not now")));
    const { user } = page();
    await row("Finance");
    await user.click(button("Edit Finance"));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Not now")).toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" })).toBeEnabled();
  });
});

it("names a file after its department", () => {
  expect(departmentFileName("c.xlsx", "Legal / Policy")).toBe("c_Legal_Policy.xlsx");
});

describe("the steps of a department", () => {
  it("shows what the department owns now", async () => {
    page();
    const finance = await row("Finance");
    await waitFor(() => expect(finance).toHaveTextContent("Cards: 7 · drafts: 2 · submitted: 5 · ready: 4"));
  });

  it("sends a draft, and says who has to send the file", async () => {
    mockApi.on("get", ONE, { ...ROUND, assignments: [FINANCE, { ...HEALTH, status: "draft" }] });
    mockApi.on("post", "/data-collection/assignments/a1/send", { ...FINANCE, status: "sent" });
    const { user } = page();
    await row("Finance");
    await user.click(button("Send to Health"));
    expect(screen.getByRole("dialog")).toHaveTextContent("This contact has no account");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(button("Send to Finance"));
    expect(screen.getByRole("dialog")).toHaveTextContent("gets a to-do");
    mockApi.on("get", ONE, { ...ROUND, assignments: [{ ...FINANCE, status: "sent" }] });
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Send" }));
    await waitFor(async () => expect(await row("Finance")).toHaveTextContent("Sent"));
    expect(screen.queryByRole("button", { name: "Send to Finance" })).toBeNull();
  });

  it("sends a returned file back with a reason", async () => {
    mockApi.on("get", ONE, { ...ROUND, assignments: [RETURNED] });
    mockApi.on("post", "/data-collection/assignments/a3/send-back", RETURNED);
    const { user } = page();
    await row("Legal");
    await user.click(button("Send back to Legal"));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Send back" })).toBeDisabled();
    await user.type(within(dialog).getByRole("textbox", { name: /What has to change/ }), "Add owners");
    await user.click(within(dialog).getByRole("button", { name: "Send back" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mockApi.callsOf("post")[0].body).toEqual({ comment: "Add owners" });
  });

  it("takes a file that came back by e-mail, and says why one is refused", async () => {
    mockApi.fail("upload", "/data-collection/assignments/a2/return", 422, { code: "other_assignment" });
    const { user } = page();
    await row("Health");
    await user.upload(screen.getByTestId("file-Health"), new File(["x"], "h.xlsx"));
    expect(await screen.findByText(/belongs to another request/)).toBeInTheDocument();
    mockApi.on("upload", "/data-collection/assignments/a2/return", { status: "returned" });
    mockApi.on("get", ONE, { ...ROUND, assignments: [{ ...HEALTH, status: "returned", file_name: "h.xlsx" }] });
    await user.upload(screen.getByTestId("file-Health"), new File(["x"], "h.xlsx"));
    expect(await screen.findByRole("button", { name: "h.xlsx" })).toBeInTheDocument();
  });

  it("copies the round and names who was left out", async () => {
    mockApi.on("post", `${ONE}/copy`, { id: "r2", left_out: ["Old unit"] });
    mockApi.on("get", `${LIST}/r2`, { ...ROUND, id: "r2", name: "Next" });
    mockApi.on("get", `${LIST}/r2/progress`, []);
    const { user } = page();
    await row("Finance");
    await user.click(button("Copy round"));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("textbox", { name: /^Name/ })).toHaveValue("Yearly");
    // The date is asked anew: last year's would be over.
    expect(within(dialog).getByRole("button", { name: "Create" })).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText(/^Due date/), { target: { value: "2028-03-31" } });
    await user.click(within(dialog).getByRole("button", { name: "Create" }));
    expect(await screen.findByText(/could not be asked again: Old unit/)).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Next" })).toBeInTheDocument();
  });
});

describe("importing returned files together", () => {
  const PREVIEW = `${ONE}/preview`;
  const result = (values: object) => ({
    digest: "d1",
    applied: false,
    created: 1,
    updated: 0,
    unchanged: 3,
    errors: 0,
    sheets: [],
    changes: [],
    issues: [],
    ...values,
  });
  const twin = {
    level: "error",
    code: "card_exists",
    sheet: "Applications",
    row: 5,
    column: null,
    params: { name: "Ledger", id: "c1" },
    message: null,
    file: "a3",
  };

  it("waits for a decision, checks again, and imports what was checked", async () => {
    mockApi.on("get", ONE, { ...ROUND, assignments: [RETURNED] });
    mockApi.on("post", PREVIEW, (_path: string, body: unknown) =>
      (body as { decisions: unknown[] }).decisions.length
        ? result({ digest: "d2" })
        : result({ errors: 1, issues: [twin] }),
    );
    mockApi.on("post", `${ONE}/import`, result({ applied: true }));
    const { user } = page();
    await row("Legal");
    expect(screen.getByRole("button", { name: /Import 0 files/ })).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: "Select the file of Legal" }));
    await user.click(screen.getByRole("button", { name: /Import 1 file/ }));
    const dialog = await screen.findByRole("dialog");
    await user.click(await within(dialog).findByRole("button", { name: "The same one" }));
    await user.click(within(dialog).getByRole("button", { name: "Check again" }));
    await user.click(await within(dialog).findByRole("button", { name: "Import 1 change" }));
    expect(await within(dialog).findByRole("button", { name: "Close" })).toBeInTheDocument();
    const decision = { assignment_id: "a3", sheet: "Applications", row: 5, action: "same" };
    expect(mockApi.callsOf("post").map((c) => c.body)).toEqual([
      { assignment_ids: ["a3"], lang: "en", decisions: [] },
      { assignment_ids: ["a3"], lang: "en", decisions: [decision] },
      { assignment_ids: ["a3"], lang: "en", decisions: [decision], digest: "d2" },
    ]);
  });

  it("confirms a file that changes nothing", async () => {
    mockApi.on("get", ONE, { ...ROUND, assignments: [RETURNED] });
    mockApi.on("post", PREVIEW, result({ created: 0 }));
    const { user } = page();
    await row("Legal");
    await user.click(screen.getByRole("checkbox", { name: "Select all returned files" }));
    await user.click(screen.getByRole("button", { name: /Import 1 file/ }));
    expect(await screen.findByRole("button", { name: "Confirm without changes" })).toBeEnabled();
  });
});

describe("the steps, one by one", () => {
  const show = (over: Partial<CollectionAssignment>) => {
    mockApi.on("get", ONE, { ...ROUND, assignments: [{ ...FINANCE, ...over }] });
    return page();
  };
  const offered = async () =>
    within(await row("Finance"))
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label") ?? b.textContent);

  it.each([
    ["draft", ["Download the file of Finance", "Send to Finance", "Edit Finance", "Remove Finance"]],
    ["sent", ["Upload returned file: Finance", "Download the file of Finance", "Cancel the request to Finance"]],
    [
      "returned",
      [
        "Upload returned file: Finance",
        "Download the file of Finance",
        "Send back to Finance",
        "Cancel the request to Finance",
      ],
    ],
    ["imported", ["Download the file of Finance", "Close Finance"]],
  ])("offers what fits a department that is %s", async (status, names) => {
    show({ status });
    expect(await offered()).toEqual(names);
    expect(screen.queryAllByRole("checkbox")).toHaveLength(status === "returned" ? 2 : 0);
    expect(screen.queryByRole("button", { name: /Import \d+ file/ }) !== null).toBe(status === "returned");
  });

  it.each(["closed", "cancelled"])("offers nothing once it is %s", async (status) => {
    show({ status });
    expect(within(await row("Finance")).queryByRole("button")).toBeNull();
  });

  it.each([
    ["cancel", "sent", "Cancel the request to Finance", "Cancel the request", /The to-do of the contact person is removed/],
    ["close", "imported", "Close Finance", "Close", /deleted after 90 days/],
  ])("asks before it does: %s", async (name, status, action, confirm, help) => {
    mockApi.on("post", `/data-collection/assignments/a1/${name}`, FINANCE);
    const { user } = show({ status, contact: null });
    await row("Finance");
    await user.click(button(action));
    const dialog = screen.getByRole("dialog", { name: action });
    expect(dialog).toHaveTextContent(help);
    expect(mockApi.callsOf("post")).toHaveLength(0);
    await user.click(within(dialog).getByRole("button", { name: confirm }));
    await waitFor(() => expect(mockApi.callsOf("post").map((c) => c.path)).toEqual([
      `/data-collection/assignments/a1/${name}`,
    ]));
  });

  it("shows what the import did, and nobody to ask", async () => {
    show({ status: "imported", created: 3, updated: null, contact: null });
    expect(await row("Finance")).toHaveTextContent("New: 3, changed: 0");
    expect(await row("Finance")).toHaveTextContent("None");
    expect(await row("Finance")).not.toHaveTextContent("late");
  });

  it("opens the returned file, and says why it may not be read", async () => {
    mockApi.fail("getRaw", "/data-collection/assignments/a1/returned", 403, { code: "file_restricted" });
    const { user } = show({ status: "returned", file_name: "back.xlsx" });
    await row("Finance");
    await user.click(button("back.xlsx"));
    expect(await screen.findByText(/cards or costs you are not allowed to see/)).toBeInTheDocument();
    mockApi.on("getRaw", "/data-collection/assignments/a1/returned", () => new Response("bytes"));
    await user.click(button("back.xlsx"));
    await waitFor(() => expect(saveBlob).toHaveBeenCalledWith(expect.anything(), "back.xlsx"));
    expect(screen.queryByText(/not allowed to see/)).toBeNull();
    expect(button("Replace file: Finance")).toBeInTheDocument();
  });

  it("reads the figures again when a department is asked for something else", async () => {
    mockApi.on("patch", "/data-collection/assignments/a1", FINANCE);
    const { user } = show({});
    await waitFor(async () => expect(await row("Finance")).toHaveTextContent("Cards: 7"));
    mockApi.on("get", `${ONE}/progress`, [
      { assignment_id: "a1", cards: 9, drafts: 0, submitted: 9, ready: 9 },
    ]);
    await user.click(button("Edit Finance"));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
    await waitFor(async () => expect(await row("Finance")).toHaveTextContent("Cards: 9"));
  });

  it("selects several files, and takes one back", async () => {
    mockApi.on("get", ONE, {
      ...ROUND,
      assignments: [RETURNED, { ...RETURNED, id: "a4", unit: { id: "u4", name: "Audit" } }, HEALTH],
    });
    const { user } = page();
    await row("Legal");
    const all = screen.getByRole("checkbox", { name: "Select all returned files" });
    await user.click(screen.getByRole("checkbox", { name: "Select the file of Audit" }));
    expect(all).toHaveAttribute("data-indeterminate", "true");
    await user.click(all);
    expect(screen.getByRole("button", { name: /Import 2 files$/ })).toBeEnabled();
    expect(all).toHaveAttribute("data-indeterminate", "false");
    await user.click(screen.getByRole("checkbox", { name: "Select the file of Audit" }));
    expect(screen.getByRole("button", { name: /Import 1 file$/ })).toBeEnabled();
    await user.click(all);
    await user.click(all);
    expect(screen.getByRole("button", { name: /Import 0 files$/ })).toBeDisabled();
  });

  it("says why the round cannot be read", async () => {
    mockApi.on("get", ONE, () => Promise.reject(new Error("Gone")));
    page();
    expect(await screen.findByText("Gone")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("goes back to the list", async () => {
    const { user } = page();
    await row("Finance");
    await user.click(screen.getByRole("button", { name: /Data collection$/ }));
    expect(await screen.findByRole("button", { name: /New round/ })).toBeInTheDocument();
  });

  it("downloads in the chosen language", async () => {
    mockApi.on("getRaw", /./, () => new Response("bytes"));
    const { user } = page();
    await row("Finance");
    await user.click(button("Download the file of Finance"));
    expect(screen.getByRole("dialog")).toHaveTextContent("Include costs only if");
    await user.click(screen.getByRole("combobox", { name: /Language/ }));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["English", "العربية"]);
    await user.click(screen.getByRole("option", { name: "العربية" }));
    await user.click(button("Download"));
    // The server named no file: the usual name, with the department.
    await waitFor(() => expect(saveBlob).toHaveBeenCalledWith(expect.anything(), "govorg_collector_Finance.xlsx"));
    expect(mockApi.callsOf("getRaw")[0].path).toContain("lang=ar");
  });
});
