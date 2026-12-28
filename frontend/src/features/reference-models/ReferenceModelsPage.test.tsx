import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useActiveReferenceModels", () => ({
  invalidateActiveReferenceModels: vi.fn(),
}));
vi.mock("@/features/reference-models/browse/NarrativeEditor", () => ({
  default: ({
    open,
    model,
    onSaved,
  }: {
    open: boolean;
    model: { id: string; name: string } | null;
    onSaved: (m: { id: string; name: string }) => void;
  }) =>
    open && model ? (
      <button onClick={() => onSaved({ ...model, name: "Renamed by poster" })}>save poster</button>
    ) : null,
}));
vi.mock("@/features/reference-models/browse/VersionsDialog", () => ({
  default: ({ open, model }: { open: boolean; model: { name: string } | null }) =>
    open && model ? <div>versions of {model.name}</div> : null,
}));

import { mockApi } from "@/test/apiMock";
import { renderWithProviders, userWith } from "@/test/render";
import { invalidateActiveReferenceModels } from "@/hooks/useActiveReferenceModels";
import type { ReferenceModel, ReferenceModelItem } from "@/types";
import ReferenceModelsPage from "./ReferenceModelsPage";

function model(id: string, over: Partial<ReferenceModel> = {}): ReferenceModel {
  return {
    id,
    domain: "business",
    key: null,
    name: `Model ${id}`,
    description: null,
    version: "1.0",
    source: "agency",
    status: "draft",
    built_in: false,
    created_by: null,
    published_by: null,
    published_at: null,
    created_at: null,
    item_count: 0,
    ...over,
  };
}

const MODELS = [
  model("m1", { name: "Business RM", status: "published", item_count: 3,
    description: "The national business model" }),
  model("m2", { name: "Draft RM" }),
  model("m3", { name: "Review RM", status: "in_review" }),
  model("m4", { name: "Data RM", domain: "data" }),
];

function item(id: string, parent: string | null, over: Partial<ReferenceModelItem> = {}) {
  return {
    id,
    model_id: "m1",
    parent_id: parent,
    code: id.toUpperCase(),
    name: `Item ${id}`,
    description: null,
    sort_order: 0,
    ...over,
  };
}

const ITEMS: ReferenceModelItem[] = [
  item("b1", "a1", { description: "child" }),
  item("a1", null),
  item("z9", "gone", { name: "عنصر Item z9" }),
];

const PUBLISHER = userWith("reference_models.manage", "governance.approve_step");
const MANAGER = userWith("reference_models.manage");

beforeEach(() => {
  mockApi.reset();
  vi.mocked(invalidateActiveReferenceModels).mockClear();
  mockApi.on("get", "/reference-models", { models: MODELS });
  mockApi.on("get", /^\/reference-models\/m\d$/, (path) => ({
    model: MODELS.find((m) => path.endsWith(m.id)),
    items: path.endsWith("m1") ? ITEMS : [],
  }));
  mockApi.on("post", /^\/reference-models\/m\d\/(publish|archive|submit|reject)$/, {});
  mockApi.on("delete", /^\/reference-models\//, {});
  mockApi.on("patch", /^\/reference-models\//, {});
});

const rowOf = (text: string) => screen.getByText(text).closest("tr")!;
const publishButton = (name: string) =>
  within(rowOf(name)).getByLabelText(/Publish/).querySelector("button")!;
const dialogGone = () =>
  waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
const posts = (path: string) =>
  mockApi.calls.filter((c) => c.method === "post" && c.path === path).length;

async function selectModel(name = "Business RM") {
  await waitFor(() => expect(screen.getByText(name)).toBeInTheDocument());
  fireEvent.click(rowOf(name));
  await screen.findByText(`Items — ${name}`);
}

describe("ReferenceModelsPage", () => {
  it("lists the domain's models with their state and counts each domain", async () => {
    renderWithProviders(<ReferenceModelsPage />, { user: userWith("reference_models.view") });
    expect(await screen.findByText("Business RM")).toBeInTheDocument();
    expect(screen.getByText("Published")).toBeInTheDocument();
    expect(screen.getByText("In review")).toBeInTheDocument();
    expect(screen.queryByText("Data RM")).not.toBeInTheDocument();
    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(6);
    expect(tabs[0]).toHaveTextContent("(3)");
    expect(tabs[3]).toHaveTextContent("(1)");
    // A viewer can export and see versions, but not manage.
    expect(screen.queryByRole("button", { name: /New model/ })).not.toBeInTheDocument();
    expect(within(rowOf("Business RM")).getAllByRole("button")).toHaveLength(2);
  });

  it("switches domain, drops the selection outside it and shows an empty domain", async () => {
    const { user } = renderWithProviders(<ReferenceModelsPage />, { user: MANAGER });
    await selectModel();
    await user.click(screen.getAllByRole("tab")[3]);
    expect(await screen.findByText("Data RM")).toBeInTheDocument();
    expect(screen.queryByText(/^Items — /)).not.toBeInTheDocument();
    await user.click(screen.getAllByRole("tab")[5]);
    expect(screen.getByText("No reference models in this domain yet.")).toBeInTheDocument();
  });

  it("shows a load error from the server's detail, and can dismiss it", async () => {
    mockApi.fail("get", "/reference-models", 500, "database down");
    const { user } = renderWithProviders(<ReferenceModelsPage />, { user: MANAGER });
    expect(await screen.findByText("database down")).toBeInTheDocument();
    await user.click(within(screen.getByRole("alert")).getByRole("button"));
    expect(screen.queryByText("database down")).not.toBeInTheDocument();
  });

  it("renders the item tree with children under parents and orphans last", async () => {
    renderWithProviders(<ReferenceModelsPage />, { user: MANAGER });
    await selectModel();
    expect(await screen.findByText("The national business model")).toBeInTheDocument();
    await screen.findByText("Item a1");
    const codes = screen
      .getAllByText(/^(A1|B1|Z9)$/)
      .map((el) => el.textContent);
    expect(codes).toEqual(["A1", "B1", "Z9"]);
    expect(screen.getByText("عنصر Item z9")).toHaveAttribute("dir", "auto");
  });

  it("says when a model has no items", async () => {
    renderWithProviders(<ReferenceModelsPage />, { user: MANAGER });
    await selectModel("Draft RM");
    expect(await screen.findByText(/No items yet/)).toBeInTheDocument();
  });

  it("creates a model in the current domain and selects it", async () => {
    mockApi.on("post", "/reference-models", model("m9", { name: "Fresh" }));
    const { user } = renderWithProviders(<ReferenceModelsPage />, { user: MANAGER });
    await user.click(await screen.findByRole("button", { name: /New model/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Save" })).toBeDisabled();
    await user.type(within(dialog).getByLabelText("Name"), " Fresh ");
    await user.clear(within(dialog).getByLabelText("Version"));
    await user.click(within(dialog).getByLabelText("Source"));
    await user.click(await screen.findByRole("option", { name: "National" }));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "post",
        path: "/reference-models",
        body: {
          name: "Fresh",
          description: null,
          version: "1.0",
          source: "national",
          domain: "business",
        },
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mockApi.calls.some((c) => c.method === "get" && c.path === "/reference-models/m9"))
      .toBe(true);
  });

  it("edits a model, and shows a save error", async () => {
    const { user } = renderWithProviders(<ReferenceModelsPage />, { user: MANAGER });
    await screen.findByText("Draft RM");
    await user.click(within(rowOf("Draft RM")).getByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Name")).toHaveValue("Draft RM");
    // One name in any language, and the text sets its own direction.
    expect(within(dialog).queryByLabelText(/Arabic/)).not.toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText("Name"));
    expect(within(dialog).getByLabelText("Name")).not.toHaveAttribute("dir");
    await user.type(within(dialog).getByLabelText("Name"), "مسودة RM");
    expect(within(dialog).getByLabelText("Name")).toHaveAttribute("dir", "auto");
    expect(within(dialog).getByLabelText("Description")).not.toHaveAttribute("dir");
    await user.type(within(dialog).getByLabelText("Description"), "Notes");
    expect(within(dialog).getByLabelText("Description")).toHaveAttribute("dir", "auto");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "patch",
        path: "/reference-models/m2",
        body: {
          name: "مسودة RM",
          description: "Notes",
          version: "1.0",
          source: "agency",
        },
      }),
    );
    await dialogGone();

    mockApi.fail("patch", "/reference-models/m2", 409, "name taken");
    await user.click(within(rowOf("Draft RM")).getByRole("button", { name: "Edit" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Save" }));
    expect(await screen.findByText("name taken")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
  });

  it("runs the review lifecycle: submit, reject, publish, archive, delete", async () => {
    const { user } = renderWithProviders(<ReferenceModelsPage />, { user: PUBLISHER });
    await screen.findByText("Draft RM");
    await user.click(within(rowOf("Draft RM")).getByRole("button", { name: "Submit for review" }));
    await waitFor(() => expect(posts("/reference-models/m2/submit")).toBe(1));

    await user.click(within(rowOf("Review RM")).getByRole("button", { name: /Reject/ }));
    await waitFor(() => expect(posts("/reference-models/m3/reject")).toBe(1));

    await user.click(publishButton("Review RM"));
    const confirm = await screen.findByRole("dialog");
    expect(confirm).toHaveTextContent("Review RM");
    await user.click(within(confirm).getByRole("button", { name: "Publish" }));
    await waitFor(() => expect(posts("/reference-models/m3/publish")).toBe(1));
    await dialogGone();
    expect(invalidateActiveReferenceModels).toHaveBeenCalledTimes(1);

    await user.click(within(rowOf("Business RM")).getByRole("button", { name: "Archive" }));
    await waitFor(() => expect(posts("/reference-models/m1/archive")).toBe(1));
    expect(invalidateActiveReferenceModels).toHaveBeenCalledTimes(2);

    // A published model cannot be deleted; a draft can.
    expect(within(rowOf("Business RM")).queryByRole("button", { name: "Delete" })).toBeNull();
    await user.click(within(rowOf("Draft RM")).getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(mockApi.calls.some((c) => c.method === "delete" && c.path === "/reference-models/m2"))
        .toBe(true),
    );
  });

  it("names the failing lifecycle step", async () => {
    mockApi.fail("post", "/reference-models/m2/submit", 400, "missing items");
    mockApi.fail("post", "/reference-models/m1/archive", 400, "in use");
    mockApi.fail("post", "/reference-models/m3/reject", 400, "not yours");
    mockApi.fail("delete", "/reference-models/m2", 400, "locked");
    const { user } = renderWithProviders(<ReferenceModelsPage />, { user: PUBLISHER });
    await screen.findByText("Draft RM");
    await user.click(within(rowOf("Draft RM")).getByRole("button", { name: "Submit for review" }));
    expect(await screen.findByText("missing items")).toBeInTheDocument();
    await user.click(within(rowOf("Business RM")).getByRole("button", { name: "Archive" }));
    expect(await screen.findByText("in use")).toBeInTheDocument();
    await user.click(within(rowOf("Review RM")).getByRole("button", { name: /Reject/ }));
    expect(await screen.findByText("not yours")).toBeInTheDocument();
    await user.click(within(rowOf("Draft RM")).getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("locked")).toBeInTheDocument();
  });

  it("keeps Publish disabled without the governance permission", async () => {
    renderWithProviders(<ReferenceModelsPage />, { user: MANAGER });
    await screen.findByText("Draft RM");
    expect(publishButton("Draft RM")).toBeDisabled();
    expect(within(rowOf("Review RM")).queryByRole("button", { name: /Reject/ })).toBeNull();
  });

  it("shows a publish error", async () => {
    mockApi.fail("post", "/reference-models/m2/publish", 409, "superseded");
    const { user } = renderWithProviders(<ReferenceModelsPage />, { user: PUBLISHER });
    await screen.findByText("Draft RM");
    await user.click(publishButton("Draft RM"));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Publish" }));
    expect(await screen.findByText("superseded")).toBeInTheDocument();
    expect(invalidateActiveReferenceModels).not.toHaveBeenCalled();
  });

  it("opens the version history and the poster editor", async () => {
    const { user } = renderWithProviders(<ReferenceModelsPage />, { user: MANAGER });
    await screen.findByText("Business RM");
    await user.click(within(rowOf("Business RM")).getByRole("button", { name: "Version history" }));
    expect(screen.getByText("versions of Business RM")).toBeInTheDocument();
    await user.click(within(rowOf("Draft RM")).getByRole("button", { name: "Poster content" }));
    await user.click(screen.getByRole("button", { name: "save poster" }));
    expect(await screen.findByText("Poster content saved")).toBeInTheDocument();
    expect(screen.getByText("Renamed by poster")).toBeInTheDocument();
  });

  describe("items", () => {
    it("adds a root item and a child item", async () => {
      mockApi.on("post", "/reference-models/m1/items", {});
      const { user } = renderWithProviders(<ReferenceModelsPage />, { user: MANAGER });
      await selectModel();
      await user.click(screen.getByRole("button", { name: /Add item/ }));
      let dialog = await screen.findByRole("dialog");
      expect(within(dialog).getByRole("button", { name: "Save" })).toBeDisabled();
      await user.type(within(dialog).getByLabelText("Code"), " NEW ");
      await user.type(within(dialog).getByLabelText("Name"), " New item ");
      fireEvent.change(within(dialog).getByLabelText("Sort order"), { target: { value: "7" } });
      await user.click(within(dialog).getByRole("button", { name: "Save" }));
      await waitFor(() =>
        expect(mockApi.calls).toContainEqual({
          method: "post",
          path: "/reference-models/m1/items",
          body: {
            code: "NEW",
            name: "New item",
            description: null,
            sort_order: 7,
            parent_id: null,
          },
        }),
      );
      await dialogGone();

      await screen.findByText("Item a1");
      await user.click(within(rowOf("Item a1")).getByRole("button", { name: "Add child" }));
      dialog = await screen.findByRole("dialog");
      await user.type(within(dialog).getByLabelText("Code"), "C");
      await user.type(within(dialog).getByLabelText("Name"), "Child");
      fireEvent.change(within(dialog).getByLabelText("Sort order"), { target: { value: "x" } });
      await user.click(within(dialog).getByRole("button", { name: "Save" }));
      await waitFor(() =>
        expect(mockApi.calls).toContainEqual({
          method: "post",
          path: "/reference-models/m1/items",
          body: {
            code: "C",
            name: "Child",
            description: null,
            sort_order: 0,
            parent_id: "a1",
          },
        }),
      );
    });

    it("edits an item: keeping a parent, or clearing it", async () => {
      const { user } = renderWithProviders(<ReferenceModelsPage />, { user: MANAGER });
      await selectModel();
      await screen.findByText("Item b1");
      const editButton = (name: string) => within(rowOf(name)).getAllByRole("button")[1];

      await user.click(editButton("Item b1"));
      let dialog = await screen.findByRole("dialog");
      expect(within(dialog).getByLabelText("Code")).toHaveValue("B1");
      for (const box of ["Name", "Description"]) {
        expect(within(dialog).getByLabelText(box)).toHaveAttribute("dir", "auto");
      }
      await user.click(within(dialog).getByRole("button", { name: "Save" }));
      await waitFor(() =>
        expect(mockApi.calls).toContainEqual({
          method: "patch",
          path: "/reference-models/items/b1",
          body: {
            code: "B1",
            name: "Item b1",
            description: "child",
            sort_order: 0,
            parent_id: "a1",
          },
        }),
      );
      await dialogGone();

      await screen.findByText("Item b1");
      await user.click(editButton("Item b1"));
      dialog = await screen.findByRole("dialog");
      await user.click(within(dialog).getByLabelText("Parent item"));
      const options = await screen.findAllByRole("option");
      // The item itself is never offered as its own parent.
      expect(options.map((o) => o.textContent)).not.toContain("B1 — Item b1");
      await user.click(screen.getByRole("option", { name: "None (root item)" }));
      await user.click(within(dialog).getByRole("button", { name: "Save" }));
      await waitFor(() =>
        expect(mockApi.calls).toContainEqual(
          expect.objectContaining({
            method: "patch",
            path: "/reference-models/items/b1",
            body: expect.objectContaining({ clear_parent: true }),
          }),
        ),
      );
    });

    it("deletes an item", async () => {
      mockApi.on("delete", "/reference-models/items/a1", {});
      const { user } = renderWithProviders(<ReferenceModelsPage />, { user: MANAGER });
      await selectModel();
      await screen.findByText("Item a1");
      await user.click(within(rowOf("Item a1")).getAllByRole("button")[2]);
      await waitFor(() =>
        expect(
          mockApi.calls.some(
            (c) => c.method === "delete" && c.path === "/reference-models/items/a1",
          ),
        ).toBe(true),
      );
    });

    it("shows item errors", async () => {
      mockApi.fail("delete", "/reference-models/items/a1", 400, "has children");
      mockApi.fail("get", "/reference-models/m1", 500, "items failed");
      const { user } = renderWithProviders(<ReferenceModelsPage />, { user: MANAGER });
      await screen.findByText("Business RM");
      fireEvent.click(rowOf("Business RM"));
      expect(await screen.findByText("items failed")).toBeInTheDocument();
      expect(user).toBeDefined();
    });
  });

  describe("export and import", () => {
    const createObjectURL = vi.fn(() => "blob:x");
    const revokeObjectURL = vi.fn();
    beforeEach(() => {
      Object.assign(URL, { createObjectURL, revokeObjectURL });
    });
    afterEach(() => {
      createObjectURL.mockClear();
      revokeObjectURL.mockClear();
    });

    it("downloads a model as xlsx with a safe file name", async () => {
      mockApi.on("getRaw", "/reference-models/m1/export", {
        blob: async () => new Blob(["x"]),
      });
      const clicked: string[] = [];
      const spy = vi
        .spyOn(HTMLAnchorElement.prototype, "click")
        .mockImplementation(function (this: HTMLAnchorElement) {
          clicked.push(this.download);
        });
      const { user } = renderWithProviders(<ReferenceModelsPage />, { user: MANAGER });
      await screen.findByText("Business RM");
      await user.click(within(rowOf("Business RM")).getByRole("button", { name: "Export (.xlsx)" }));
      await waitFor(() => expect(clicked).toEqual(["Business_RM.xlsx"]));
      expect(revokeObjectURL).toHaveBeenCalledWith("blob:x");
      spy.mockRestore();
    });

    it("reports an export failure", async () => {
      mockApi.fail("getRaw", "/reference-models/m1/export", 500, "no file");
      const { user } = renderWithProviders(<ReferenceModelsPage />, { user: MANAGER });
      await screen.findByText("Business RM");
      await user.click(within(rowOf("Business RM")).getByRole("button", { name: "Export (.xlsx)" }));
      expect(await screen.findByText("no file")).toBeInTheDocument();
    });

    it("imports items into the selected model and summarises the result", async () => {
      mockApi.on("upload", "/reference-models/m1/import", {
        summary: { created: 2, updated: 1 },
        errors: ["row 4: no code"],
      });
      const { user } = renderWithProviders(<ReferenceModelsPage />, { user: MANAGER });
      await selectModel();
      const input = screen
        .getByText("Import items")
        .closest("label")!
        .querySelector("input") as HTMLInputElement;
      await user.upload(input, new File(["x"], "items.xlsx"));
      expect(
        await screen.findByText(
          "Import complete: 2 created, 1 updated, 0 unchanged — row 4: no code",
        ),
      ).toBeInTheDocument();
    });

    it("imports a file as a new model named after the file", async () => {
      mockApi.on("upload", "/reference-models/import", {
        model: model("m9"),
        summary: { created: 5, updated: 0, unchanged: 1 },
        errors: [],
      });
      const { user } = renderWithProviders(<ReferenceModelsPage />, { user: MANAGER });
      await user.click(await screen.findByRole("button", { name: /Import from file/ }));
      const dialog = await screen.findByRole("dialog");
      const input = dialog.querySelector('input[type="file"]') as HTMLInputElement;
      await user.upload(input, new File(["x"], "Sector.xlsx"));
      expect(
        await screen.findByText("Import complete: 5 created, 0 updated, 1 unchanged"),
      ).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    });

    it("reports an import failure", async () => {
      mockApi.fail("upload", "/reference-models/import", 422, "bad columns");
      const { user } = renderWithProviders(<ReferenceModelsPage />, { user: MANAGER });
      await user.click(await screen.findByRole("button", { name: /Import from file/ }));
      const dialog = await screen.findByRole("dialog");
      await user.type(within(dialog).getByLabelText("Name"), "Named");
      await user.upload(
        dialog.querySelector('input[type="file"]') as HTMLInputElement,
        new File(["x"], "a.xlsx"),
      );
      expect(await screen.findByText("bad columns")).toBeInTheDocument();
      await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    });
  });
});
