import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
// The picker has its own suite; here it hands over a fixed card per role.
vi.mock("@/components/CardPicker", () => ({
  default: ({
    label,
    onChange,
  }: {
    label: string;
    onChange: (v: { id: string; name: string; type: string } | null) => void;
  }) => {
    const card =
      label === "Target card"
        ? { id: "p1", name: "Invoice", type: "Process" }
        : { id: "a1", name: "Billing", type: "Application" };
    return (
      <div>
        <button onClick={() => onChange(card)}>pick {label}</button>
        <button onClick={() => onChange(null)}>clear {label}</button>
      </div>
    );
  },
}));
vi.mock("@/hooks/useMetamodel", async () => {
  const f = await import("@/test/fixtures/metamodel");
  const types = [
    f.makeCardType({ key: "Application", label: "Application" }),
    f.makeCardType({ key: "Process", label: "Process" }),
  ];
  const relationTypes = [
    f.makeRelationType({ key: "appToProc", label: "supports",
      source_type_key: "Application", target_type_key: "Process" }),
    f.makeRelationType({ key: "procToApp", label: "runs on",
      source_type_key: "Process", target_type_key: "Application" }),
  ];
  return { useMetamodel: () => ({ types, relationTypes, getType: () => undefined }) };
});

import { mockApi } from "@/test/apiMock";
import { renderWithProviders } from "@/test/render";
import ScenarioPlanning from "./ScenarioPlanning";

const CHANGES = [
  { id: "c1", op: "add", card_type: "Application", target_card_id: null, name: "New CRM",
    payload: {}, merge_status: null },
  { id: "c2", op: "retire", card_type: "Application", target_card_id: "x", name: "Old CRM",
    payload: {}, merge_status: null },
];

function detail(status = "draft", changes: unknown[] = CHANGES) {
  return { id: "s1", name: "Target 2027", description: "Plan", status, changes };
}

const DIFF = {
  summary: { changes: 2, added: 1, modified: 0, retired: 1, relations_added: 2,
    relations_removed: 1, impact_affected: 5, drift_conflicts: 1 },
  changes: [
    { id: "c1", impact_affected: 3, missing_target: false, drift: [] },
    { id: "c2", impact_affected: null, missing_target: true, drift: ["name", "lifecycle"] },
  ],
};

let confirmSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  mockApi.reset();
  mockApi.on("get", "/scenarios", [
    { id: "s1", name: "Target 2027", status: "draft", change_count: 2 },
    { id: "s2", name: "Merged one", status: "merged", change_count: 1 },
  ]);
  mockApi.on("get", "/scenarios/s1", () => detail());
  mockApi.on("get", "/scenarios/s1/diff", DIFF);
  mockApi.on("get", "/scenarios/s2", {
    ...detail("merged", [
      { ...CHANGES[0], merge_status: "applied" },
      { ...CHANGES[1], id: "c3", merge_status: "conflict" },
      { ...CHANGES[1], id: "c4", merge_status: "drift" },
      { ...CHANGES[1], id: "c5", merge_status: null },
    ]),
    id: "s2",
    name: "Merged one",
  });
  mockApi.on("get", "/scenarios/s2/diff", {
    summary: { ...DIFF.summary, relations_added: 0, relations_removed: 0, drift_conflicts: 0 },
    changes: [],
  });
  mockApi.on("post", "/scenarios/s1/changes", {});
  mockApi.on("delete", /^\/scenarios\//, {});
  mockApi.on("patch", "/scenarios/s1", {});
  confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
});

afterEach(() => confirmSpy.mockRestore());

async function openS1() {
  const view = renderWithProviders(<ScenarioPlanning />);
  await view.user.click(await screen.findByText("Target 2027"));
  await screen.findByRole("button", { name: /Add change/ });
  return view;
}

const changePosts = () =>
  mockApi.calls.filter((c) => c.method === "post" && c.path === "/scenarios/s1/changes");

describe("ScenarioPlanning — list", () => {
  it("lists scenarios with their change count and status", async () => {
    renderWithProviders(<ScenarioPlanning />);
    expect(await screen.findByText("Target 2027")).toBeInTheDocument();
    expect(screen.getByText("2 changes")).toBeInTheDocument();
    expect(screen.getByText("1 change")).toBeInTheDocument();
    expect(screen.getByText("Merged")).toBeInTheDocument();
  });

  it("shows the empty state", async () => {
    mockApi.on("get", "/scenarios", []);
    renderWithProviders(<ScenarioPlanning />);
    expect(await screen.findByText(/No scenarios yet/)).toBeInTheDocument();
  });

  it("creates a scenario and opens it, ignoring a blank name", async () => {
    mockApi.on("post", "/scenarios", { id: "s1", name: "Target 2027", status: "draft",
      change_count: 0 });
    const { user } = renderWithProviders(<ScenarioPlanning />);
    await user.click(await screen.findByRole("button", { name: /New scenario/ }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Create" }));
    expect(mockApi.calls.some((c) => c.method === "post")).toBe(false);
    await user.type(within(dialog).getByLabelText("Scenario name"), "Target 2027");
    await user.click(within(dialog).getByRole("button", { name: "Create" }));
    expect(await screen.findByRole("button", { name: /Add change/ })).toBeInTheDocument();
    expect(mockApi.calls).toContainEqual({
      method: "post",
      path: "/scenarios",
      body: { name: "Target 2027" },
    });
  });

  it("closes the new-scenario dialog on cancel", async () => {
    const { user } = renderWithProviders(<ScenarioPlanning />);
    await user.click(await screen.findByRole("button", { name: /New scenario/ }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});

describe("ScenarioPlanning — detail", () => {
  it("shows the diff summary and flags missing targets and drift", async () => {
    await openS1();
    expect(screen.getByText("+2 / -1")).toBeInTheDocument();
    expect(screen.getByText("Drift conflicts")).toBeInTheDocument();
    expect(screen.getByText("Target deleted")).toBeInTheDocument();
    expect(screen.getByText("Baseline drift").closest(".MuiChip-root")).toHaveAttribute(
      "title",
      "name, lifecycle",
    );
    const rows = screen.getAllByRole("row");
    expect(within(rows[1]).getByText("3")).toBeInTheDocument();
    expect(within(rows[2]).getByText("—")).toBeInTheDocument();
  });

  it("shows a merged scenario's outcomes and no editing", async () => {
    const { user } = renderWithProviders(<ScenarioPlanning />);
    await user.click(await screen.findByText("Merged one"));
    expect(await screen.findByText("Outcome")).toBeInTheDocument();
    expect(screen.getByText("Applied")).toBeInTheDocument();
    expect(screen.getByText("Conflict")).toBeInTheDocument();
    expect(screen.getByText("Drift")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add change/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Drift conflicts")).not.toBeInTheDocument();
    expect(screen.queryByText("Relations")).not.toBeInTheDocument();
  });

  it("goes back to the list", async () => {
    const { user } = await openS1();
    await user.click(screen.getAllByRole("button")[0]);
    expect(await screen.findByText("Merged one")).toBeInTheDocument();
  });

  it("edits the name and description", async () => {
    const { user } = await openS1();
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog");
    const nameField = within(dialog).getByLabelText("Scenario name");
    expect(nameField).toHaveValue("Target 2027");
    await user.clear(nameField);
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(mockApi.calls.some((c) => c.method === "patch")).toBe(false);
    await user.type(nameField, "Target 2028");
    await user.clear(within(dialog).getByLabelText("Description"));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "patch",
        path: "/scenarios/s1",
        body: { name: "Target 2028", description: null },
      }),
    );
  });

  it("deletes a scenario after confirmation only", async () => {
    confirmSpy.mockReturnValueOnce(false);
    const { user } = await openS1();
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(mockApi.calls.some((c) => c.method === "delete")).toBe(false);
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Merged one")).toBeInTheDocument();
    expect(mockApi.calls).toContainEqual({ method: "delete", path: "/scenarios/s1", body: undefined });
  });

  it("deletes a change", async () => {
    const { user } = await openS1();
    const row = screen.getByText("New CRM").closest("tr")!;
    await user.click(within(row).getByRole("button"));
    await waitFor(() =>
      expect(mockApi.calls.some((c) => c.method === "delete" && c.path === "/scenarios/changes/c1"))
        .toBe(true),
    );
  });

  it("previews a merge, then confirms or forces it", async () => {
    mockApi.on("post", "/scenarios/s1/merge?dry_run=true", {
      dry_run: true, complete: false, applied: 1, conflicts: 0,
      results: [
        { id: "c1", op: "add", name: "x", outcome: "drift", reason: null },
        {
          id: "c2", op: "add_relation", name: "y", outcome: "conflict",
          reason: { code: "relation_self_link", message: "server", params: { card: "Portal" } },
        },
      ],
    });
    mockApi.on("post", "/scenarios/s1/merge", { dry_run: false, applied: 1, conflicts: 0 });
    mockApi.on("post", "/scenarios/s1/merge?force=true", { dry_run: false, applied: 2, conflicts: 0 });
    const { user } = await openS1();
    await user.click(screen.getByRole("button", { name: /Merge into repository/ }));
    expect(await screen.findByText(/1 change\(s\) will apply, 0 conflict\(s\)/)).toBeInTheDocument();
    expect(screen.getByText(/need someone with broader permissions/)).toBeInTheDocument();
    expect(screen.getByText('"Portal" cannot be linked to itself.')).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Force merge" }));
    await waitFor(() =>
      expect(mockApi.calls.some((c) => c.path === "/scenarios/s1/merge?force=true")).toBe(true),
    );

    await user.click(await screen.findByRole("button", { name: /Merge into repository/ }));
    await user.click(await screen.findByRole("button", { name: "Confirm merge" }));
    await waitFor(() =>
      expect(mockApi.calls.some((c) => c.path === "/scenarios/s1/merge")).toBe(true),
    );
  });

  it("offers no force merge when nothing drifted", async () => {
    mockApi.on("post", "/scenarios/s1/merge?dry_run=true", {
      dry_run: true, applied: 2, conflicts: 0, results: [] });
    const { user } = await openS1();
    await user.click(screen.getByRole("button", { name: /Merge into repository/ }));
    expect(await screen.findByRole("button", { name: "Confirm merge" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Force merge" })).not.toBeInTheDocument();
  });
});

describe("ScenarioPlanning — add change", () => {
  async function openDialog() {
    const view = await openS1();
    await view.user.click(screen.getByRole("button", { name: /Add change/ }));
    const dialog = await screen.findByRole("dialog");
    return { ...view, dialog };
  }

  async function chooseOp(user: ReturnType<typeof renderWithProviders>["user"], name: string) {
    fireEvent.mouseDown(screen.getByLabelText("Operation"));
    await user.click(await screen.findByRole("option", { name }));
  }

  it("adds a new card of a chosen type, requiring a name", async () => {
    const { user, dialog } = await openDialog();
    await user.click(within(dialog).getByRole("button", { name: "Add" }));
    expect(changePosts()).toHaveLength(0);
    fireEvent.mouseDown(within(dialog).getByLabelText("Type"));
    await user.click(await screen.findByRole("option", { name: "Process" }));
    await user.type(within(dialog).getByLabelText("Card name"), "Onboarding");
    await user.click(within(dialog).getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(changePosts().map((c) => c.body)).toEqual([
        { op: "add", card_type: "Process", name: "Onboarding" },
      ]),
    );
  });

  it("retires an existing card picked from a search", async () => {
    mockApi.on("get", /^\/cards\?page_size=20/, (path) => ({
      items: path.includes("search=leg")
        ? [{ id: "x1", name: "Legacy", type: "Application" }]
        : [{ id: "x0", name: "Anything", type: "Application" }],
    }));
    const { user, dialog } = await openDialog();
    await chooseOp(user, "Retire");
    await user.click(within(dialog).getByRole("button", { name: "Add" }));
    expect(changePosts()).toHaveLength(0);
    const input = within(dialog).getByLabelText("Target card");
    await user.click(input);
    await user.type(input, "leg");
    await user.click(await screen.findByRole("option", { name: "Legacy" }));
    await user.click(within(dialog).getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(changePosts().map((c) => c.body)).toEqual([{ op: "retire", target_card_id: "x1" }]),
    );
    expect(mockApi.calls.some((c) => c.path === "/cards?page_size=20")).toBe(true);
  });

  it("adds a relation between two picked cards with an eligible relation type", async () => {
    const { user, dialog } = await openDialog();
    await chooseOp(user, "Add relation");
    expect(within(dialog).getByLabelText("Relation type")).toHaveAttribute("aria-disabled", "true");
    await user.click(within(dialog).getByRole("button", { name: "Add" }));
    expect(changePosts()).toHaveLength(0);
    await user.click(within(dialog).getByRole("button", { name: "pick Source card" }));
    await user.click(within(dialog).getByRole("button", { name: "pick Target card" }));
    fireEvent.mouseDown(within(dialog).getByLabelText("Relation type"));
    const options = await screen.findAllByRole("option");
    // Only Application → Process fits Billing → Invoice.
    expect(options.map((o) => o.textContent)).toEqual(["supports"]);
    await user.click(options[0]);
    await user.click(within(dialog).getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(changePosts().map((c) => c.body)).toEqual([
        {
          op: "add_relation",
          payload: { relation_type: "appToProc", source_id: "a1", target_id: "p1" },
        },
      ]),
    );
  });

  it("removes one of a card's relations", async () => {
    mockApi.on("get", "/relations?card_id=a1", [
      { id: "r1", type: "appToProc", source: { id: "a1", name: "Billing" },
        target: { id: "p1", name: "Invoice" } },
    ]);
    const { user, dialog } = await openDialog();
    await chooseOp(user, "Remove relation");
    await user.click(within(dialog).getByRole("button", { name: "Add" }));
    expect(changePosts()).toHaveLength(0);
    await user.click(within(dialog).getByRole("button", { name: "pick Card" }));
    fireEvent.mouseDown(await within(dialog).findByLabelText("Relation to remove"));
    await user.click(await screen.findByRole("option", { name: "Billing → Invoice (appToProc)" }));
    await user.click(within(dialog).getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(changePosts().map((c) => c.body)).toEqual([
        { op: "remove_relation", payload: { relation_id: "r1" } },
      ]),
    );
  });

  it("explains a card without relations and clears on deselect", async () => {
    mockApi.on("get", "/relations?card_id=a1", []);
    const { user, dialog } = await openDialog();
    await chooseOp(user, "Remove relation");
    await user.click(within(dialog).getByRole("button", { name: "pick Card" }));
    expect(await within(dialog).findByText("This card has no relations.")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "clear Card" }));
    expect(within(dialog).queryByText("This card has no relations.")).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});
