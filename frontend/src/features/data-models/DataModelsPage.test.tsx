import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";

const navigate = vi.fn();
vi.mock("react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-router")>()),
  useNavigate: () => navigate,
}));
const auth = vi.hoisted(() => ({ permissions: {} as Record<string, boolean> }));
vi.mock("@/hooks/AuthContext", () => ({
  useAuthContext: () => ({ user: { id: "u1", permissions: auth.permissions } }),
}));
vi.mock("@/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/client")>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn(), delete: vi.fn() } };
});
vi.mock("@/hooks/useDateFormat", () => ({ useDateFormat: () => ({ formatDate: (iso: string) => `D:${iso.slice(0, 10)}` }) }));

import { api } from "@/api/client";
import DataModelsPage from "./DataModelsPage";
import { MODEL_KIND_PALETTE } from "./modelKind";

const MODELS = [
  { id: "m1", name: "Customer orders", kind: "logical", status: "draft", description: null, revision: 4, updated_at: null },
  { id: "m2", name: "الخدمات الحكومية", kind: "conceptual", status: "published", description: null, revision: 1, updated_at: null },
];

function renderPage() {
  return render(
    <MemoryRouter>
      <DataModelsPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  navigate.mockReset();
  auth.permissions = { "data_models.view": true, "data_models.edit": true };
  vi.mocked(api.get).mockReset().mockResolvedValue(MODELS);
  vi.mocked(api.post).mockReset();
  vi.mocked(api.delete).mockReset();
});

describe("DataModelsPage", () => {
  it("lists the models with kind, status and revision, and opens one", async () => {
    renderPage();
    expect(await screen.findByText("Customer orders")).toBeInTheDocument();
    const cards = within(screen.getByRole("list", { name: "Data models" })).getAllByRole("listitem");
    expect(cards).toHaveLength(2);
    expect(within(cards[0]).getByText("Logical")).toBeInTheDocument();
    expect(within(cards[0]).getByText("Draft")).toBeInTheDocument();
    // The number counts working-draft edits, worded as the workspace header words it.
    expect(within(cards[0]).getByText("Working draft · edit 4")).toBeInTheDocument();
    expect(within(cards[0]).queryByText("Revision 4")).not.toBeInTheDocument();
    expect(within(cards[1]).getByText("Conceptual")).toBeInTheDocument();
    expect(within(cards[1]).getByText("Published")).toBeInTheDocument();
    // Each model is a bordered (outlined) card.
    expect(cards[0]).toHaveClass("MuiPaper-outlined");
    await userEvent.click(screen.getByText("الخدمات الحكومية"));
    expect(navigate).toHaveBeenCalledWith("/data-models/m2");
  });

  it("lays the models out as a grid of cards that fills the page, descriptions included", async () => {
    vi.mocked(api.get).mockResolvedValueOnce([{ ...MODELS[0], description: "Orders and their lines" }, MODELS[1]]);
    renderPage();
    const list = await screen.findByRole("list", { name: "Data models" });
    expect(list).toHaveStyle({ display: "grid" });
    // The list is there before the models arrive: wait for the cards.
    expect(await within(list).findAllByRole("listitem")).toHaveLength(2);
    expect(await within(list).findByText("Orders and their lines")).toBeInTheDocument();
    // The options button sits on the card, outside the area that opens the model.
    const first = within(list).getAllByRole("listitem")[0];
    expect(within(first).getByRole("button", { name: "Options for Customer orders" })).toBeInTheDocument();
    // Each card shows its kind's icon: logical and conceptual here.
    expect(within(first).getByTestId("dm-kind-icon-logical")).toHaveTextContent("account_tree");
    expect(within(within(list).getAllByRole("listitem")[1]).getByTestId("dm-kind-icon-conceptual")).toHaveTextContent("bubble_chart");
  });

  it("says when there are no models", async () => {
    vi.mocked(api.get).mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText("No data models yet.")).toBeInTheDocument();
  });

  it("shows a load error", async () => {
    vi.mocked(api.get).mockRejectedValue(new Error("Forbidden"));
    renderPage();
    expect(await screen.findByText("Forbidden")).toBeInTheDocument();
  });

  const startOn = async (path: "conceptual" | "logical" | "physical") => {
    await userEvent.click(await screen.findByRole("button", { name: "New data model" }));
    await userEvent.click(await screen.findByTestId(`dm-start-${path}`));
  };

  it("creates a model of the chosen kind and opens it on the inventory import", async () => {
    vi.mocked(api.post).mockResolvedValue({ ...MODELS[0], id: "new" });
    renderPage();
    await startOn("logical");
    const create = screen.getByRole("button", { name: "Create model" });
    expect(create).toBeDisabled();
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "  Billing ");
    await userEvent.click(create);
    expect(api.post).toHaveBeenCalledWith("/data-models", { name: "Billing", kind: "logical" });
    expect(navigate).toHaveBeenCalledWith("/data-models/new?start=inventory");
  });

  it("a physical design records its target database, and may start empty", async () => {
    vi.mocked(api.post).mockResolvedValue({ ...MODELS[0], id: "new" });
    renderPage();
    await startOn("physical");
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Store");
    await userEvent.type(screen.getByRole("combobox", { name: "Database engine" }), "PostgreSQL");
    await userEvent.type(screen.getByRole("textbox", { name: "Database or catalog" }), "billing");
    await userEvent.click(screen.getByRole("radio", { name: /^Empty/ }));
    await userEvent.click(screen.getByRole("button", { name: "Create model" }));
    expect(api.post).toHaveBeenCalledWith("/data-models", {
      name: "Store",
      kind: "physical",
      database_engine: "PostgreSQL",
      database_name: "billing",
    });
    expect(navigate).toHaveBeenCalledWith("/data-models/new");
  });

  it("discovering a database needs the catalog permission, and leads to the explorer", async () => {
    const first = renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "New data model" }));
    expect(await screen.findByTestId("dm-start-discover")).toBeDisabled();
    first.unmount();
    auth.permissions = { "data_models.view": true, "data_models.edit": true, "catalog.view": true };
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "New data model" }));
    await userEvent.click(await screen.findByTestId("dm-start-discover"));
    expect(navigate).toHaveBeenCalledWith("/data-models/explore");
  });

  it("shows why a create failed, and Cancel closes the dialog", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("Name already used"));
    renderPage();
    await startOn("logical");
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Dup");
    await userEvent.click(screen.getByRole("button", { name: "Create model" }));
    expect(await screen.findByText("Name already used")).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("opens New data model empty again after a Cancel", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("Name already used"));
    renderPage();
    await startOn("logical");
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Dup");
    await userEvent.type(screen.getByRole("textbox", { name: "Description" }), "Old words");
    await userEvent.click(screen.getByRole("button", { name: "Create model" }));
    expect(await screen.findByText("Name already used")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await startOn("logical");
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByRole("textbox", { name: "Name" })).toHaveValue("");
    expect(dialog.getByRole("textbox", { name: "Description" })).toHaveValue("");
    expect(dialog.queryByText("Name already used")).not.toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Create model" })).toBeDisabled();
  });

  it("offers no create button without the edit permission", async () => {
    auth.permissions = { "data_models.view": true };
    renderPage();
    await screen.findByText("Customer orders");
    expect(screen.queryByRole("button", { name: /New data model/ })).not.toBeInTheDocument();
  });

  it("each card has an options menu: open, open in a new tab, export", async () => {
    auth.permissions = { "*": true };
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Options for Customer orders" }));
    const menu = await screen.findByRole("menu");
    expect(within(menu).getAllByRole("menuitem").map((i) => i.textContent)).toEqual([
      "open_in_fullOpen",
      "open_in_newOpen in a new tab",
      "downloadExport as JSON",
    ]);
    await userEvent.click(within(menu).getByRole("menuitem", { name: /Open in a new tab/ }));
    expect(open).toHaveBeenCalledWith("/data-models/m1", "_blank", "noopener");
    await userEvent.click(screen.getByRole("button", { name: "Options for Customer orders" }));
    await userEvent.click((await screen.findAllByRole("menuitem"))[0]);
    expect(navigate).toHaveBeenCalledWith("/data-models/m1");
    open.mockRestore();
  });

  it("Export as JSON downloads the model's export, named after it", async () => {
    auth.permissions = { "*": true };
    const bundle = { format: "turboea-data-model", semantic: { entities: [] } };
    vi.mocked(api.get).mockImplementation(async (path: string) => (path === "/data-models/m1/export" ? bundle : MODELS));
    const created = vi.fn(() => "blob:x");
    const revoked = vi.fn();
    Object.assign(URL, { createObjectURL: created, revokeObjectURL: revoked });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe("Customer orders.json");
      expect(this.href).toBe("blob:x");
    });
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Options for Customer orders" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /Export as JSON/ }));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    const blob = (created.mock.calls[0] as unknown as [Blob])[0];
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsText(blob);
    });
    expect(JSON.parse(text)).toEqual(bundle);
    expect(revoked).toHaveBeenCalledWith("blob:x");
    click.mockRestore();
  });

  describe("deleting a model", () => {
    const openMenu = async () => userEvent.click(await screen.findByRole("button", { name: "Options for Customer orders" }));
    const listOf = (extra: object) => vi.mocked(api.get).mockReset().mockResolvedValue([{ ...MODELS[0], my_access: "manage", ...extra }]);

    it("asks first, then deletes and reloads the list", async () => {
      listOf({});
      vi.mocked(api.delete).mockResolvedValue(undefined);
      renderPage();
      await openMenu();
      await userEvent.click(await screen.findByRole("menuitem", { name: /Delete…/ }));
      const dialog = await screen.findByRole("dialog", { name: "Delete data model?" });
      expect(dialog).toHaveTextContent("Customer orders");
      expect(dialog).not.toHaveTextContent("published revisions");
      expect(api.delete).not.toHaveBeenCalled();
      vi.mocked(api.get).mockResolvedValue([]);
      await userEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
      expect(await screen.findByText("No data models yet.")).toBeInTheDocument();
      expect(api.delete).toHaveBeenCalledWith("/data-models/m1");
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    });

    it("says why a delete failed, and keeps the model", async () => {
      listOf({});
      vi.mocked(api.delete).mockRejectedValue(new Error("Not enough permissions on this card"));
      renderPage();
      await openMenu();
      await userEvent.click(await screen.findByRole("menuitem", { name: /Delete…/ }));
      await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
      expect(await screen.findByText("Not enough permissions on this card")).toBeInTheDocument();
      expect(api.get).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["not the owner", { my_access: "edit" }, {}],
      ["a role that cannot edit", {}, { "data_models.edit": false }],
      ["published, without the right to publish", { published_revision: 1 }, {}],
    ])("is not offered: %s", async (_why, extra, permissions) => {
      auth.permissions = { ...auth.permissions, ...permissions };
      listOf(extra);
      renderPage();
      await openMenu();
      await screen.findByRole("menu");
      expect(screen.queryByRole("menuitem", { name: /Delete…/ })).not.toBeInTheDocument();
    });

    it("warns about published revisions", async () => {
      auth.permissions = { ...auth.permissions, "data_models.publish": true };
      listOf({ published_revision: 2 });
      renderPage();
      await openMenu();
      await userEvent.click(await screen.findByRole("menuitem", { name: /Delete…/ }));
      expect(await screen.findByText("Its published revisions are deleted too.")).toBeInTheDocument();
    });
  });

  it("a failed export says why", async () => {
    auth.permissions = { "*": true };
    vi.mocked(api.get).mockImplementation(async (path: string) => {
      if (path.endsWith("/export")) throw new Error("Export refused");
      return MODELS;
    });
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Options for Customer orders" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /Export as JSON/ }));
    expect(await screen.findByText("Export refused")).toBeInTheDocument();
  });

  it("without the export permission the menu offers no export", async () => {
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Options for Customer orders" }));
    const menu = await screen.findByRole("menu");
    expect(within(menu).queryByRole("menuitem", { name: /Export as JSON/ })).not.toBeInTheDocument();
    expect(within(menu).getAllByRole("menuitem")).toHaveLength(2);
  });
});

describe("DataModelsPage sharing", () => {
  it("marks a restricted model and one shared to view only", async () => {
    vi.mocked(api.get).mockResolvedValue([
      { ...MODELS[0], access: "restricted", my_access: "manage" },
      { ...MODELS[1], access: "restricted", my_access: "view" },
    ]);
    renderPage();
    const list = await screen.findByRole("list", { name: "Data models" });
    const [mine, theirs] = await within(list).findAllByRole("listitem");
    expect(within(mine).getByText("Restricted")).toBeInTheDocument();
    expect(within(mine).queryByText("View only")).not.toBeInTheDocument();
    expect(within(theirs).getByText("View only")).toBeInTheDocument();
  });

  it("offers Share only on a model the user manages, and opens the dialog", async () => {
    vi.mocked(api.get).mockImplementation(async (path: string) =>
      path.endsWith("/access")
        ? { access: "open", owner: { id: "u1", display_name: "Me" }, shares: [], can_change_owner: false }
        : [
            { ...MODELS[0], access: "open", my_access: "manage" },
            { ...MODELS[1], access: "open", my_access: "edit" },
          ],
    );
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Options for الخدمات الحكومية" }));
    expect(screen.queryByRole("menuitem", { name: /Share…/ })).not.toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Options for Customer orders" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /Share…/ }));
    const dialog = await screen.findByRole("dialog", { name: /Share data model/ });
    expect(await within(dialog).findByText("Owner: Me")).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith("/data-models/m1/access", expect.anything());
  });

  it("marks a reverse-engineered model as observed", async () => {
    vi.mocked(api.get).mockResolvedValueOnce([
      { ...MODELS[0], kind: "physical", architecture_state: "observed" },
      MODELS[1],
    ]);
    renderPage();
    const list = await screen.findByRole("list", { name: "Data models" });
    const cards = await within(list).findAllByRole("listitem");
    expect(within(cards[0]).getByTestId("dm-observed")).toHaveTextContent("Observed");
    expect(within(cards[1]).queryByTestId("dm-observed")).toBeNull();
  });

  describe("finding a model", () => {
    const MANY = [
      { id: "a", name: "Customer orders", kind: "logical", status: "draft", description: "Orders and lines", revision: 2, updated_at: "2026-12-01T10:00:00Z" },
      { id: "b", name: "Billing store", kind: "physical", status: "published", description: "Holds customer invoices", revision: 7, updated_at: "2026-12-18T09:00:00Z" },
      { id: "c", name: "Agreements", kind: "conceptual", status: "draft", description: null, revision: 1, updated_at: "2026-12-10T08:00:00Z" },
    ];
    const names = () =>
      within(screen.getByRole("list", { name: "Data models" }))
        .getAllByRole("listitem")
        .map((li) => li.querySelector("h6, [class*=subtitle1]")?.textContent ?? "");

    beforeEach(() => {
      vi.mocked(api.get).mockReset().mockResolvedValue(MANY);
    });

    it("counts the models, lists them by name and dates each one", async () => {
      renderPage();
      await screen.findByText("Customer orders");
      expect(screen.getByTestId("dm-count")).toHaveTextContent("3");
      expect(names()).toEqual(["Agreements", "Billing store", "Customer orders"]);
      expect(screen.getByText("Updated D:2026-12-18")).toBeInTheDocument();
    });

    it("searches names and descriptions, and says when nothing matches", async () => {
      renderPage();
      await screen.findByText("Customer orders");
      const box = screen.getByRole("textbox", { name: "Search models" });
      await userEvent.type(box, "customer");
      // "Customer orders" by name, "Billing store" by its description.
      expect(names()).toEqual(["Billing store", "Customer orders"]);
      expect(screen.getByTestId("dm-count")).toHaveTextContent("2 of 3");
      await userEvent.clear(box);
      await userEvent.type(box, "zzz");
      expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveTextContent("No data models match your search or filter.");
      await userEvent.click(screen.getByRole("button", { name: "Clear search and filter" }));
      expect(box).toHaveValue("");
      expect(names()).toHaveLength(3);
    });

    it("filters by kind and sorts by last update", async () => {
      renderPage();
      await screen.findByText("Customer orders");
      const physical = screen.getByRole("button", { name: /Physical · 1$/ });
      expect(physical).toHaveAttribute("aria-pressed", "false");
      await userEvent.click(physical);
      expect(physical).toHaveAttribute("aria-pressed", "true");
      expect(names()).toEqual(["Billing store"]);
      expect(screen.getByTestId("dm-count")).toHaveTextContent("1 of 3");
      await userEvent.click(physical);
      await userEvent.click(screen.getByRole("combobox", { name: "Sort by" }));
      await userEvent.click(screen.getByRole("option", { name: "Recently updated" }));
      expect(names()).toEqual(["Billing store", "Agreements", "Customer orders"]);
      expect(api.get).toHaveBeenCalledTimes(1);
    });

    it("offers a filter only where the models give something to choose, and groups linked models", async () => {
      vi.mocked(api.get).mockReset().mockResolvedValue([
        { ...MANY[0], linked_model_ids: ["b"], applications: [{ id: "app", name: "Portal" }] },
        { ...MANY[1], linked_model_ids: ["a"] },
        MANY[2],
      ]);
      renderPage();
      await screen.findByText("Customer orders");
      expect(screen.queryByRole("combobox", { name: "Data domain" })).toBeNull();
      expect(screen.queryByRole("combobox", { name: "Source" })).toBeNull();
      await userEvent.click(screen.getByRole("checkbox", { name: "Group related models" }));
      const group = screen.getByTestId("dm-related-group");
      expect(within(group).getAllByRole("listitem")).toHaveLength(2);
      expect(within(group).queryByText("Agreements")).toBeNull();
      expect(within(screen.getByRole("list", { name: "Not linked to another model" })).getByText("Agreements")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("combobox", { name: "Application" }));
      await userEvent.click(screen.getByRole("option", { name: "Portal" }));
      expect(screen.getByTestId("dm-count")).toHaveTextContent("1 of 3");
    });

    it("hides the search tools when there are no models", async () => {
      vi.mocked(api.get).mockReset().mockResolvedValue([]);
      renderPage();
      expect(await screen.findByText("No data models yet.")).toBeInTheDocument();
      expect(screen.queryByRole("textbox", { name: "Search models" })).not.toBeInTheDocument();
    });
  });

  it("tints each model kind with its own palette colour", () => {
    expect(new Set(Object.values(MODEL_KIND_PALETTE)).size).toBe(3);
    // Primary and info are both blue: Physical must not take info next to Logical's primary.
    expect(Object.values(MODEL_KIND_PALETTE)).not.toContain("info");
  });
});
