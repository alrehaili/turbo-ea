import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { dmContent, dmView } from "@/test/fixtures/dataModel";
import "@/i18n";
vi.mock("@/api/client", async (original) => ({ ...await original<typeof import("@/api/client")>(), api: { get: vi.fn() } }));
import { api } from "@/api/client";
import RevisionComparisonDialog from "./RevisionComparisonDialog";
const get = vi.mocked(api.get);
const published = dmContent();
const draft = dmContent({ revision: 4 });
draft.entities = draft.entities.map((e) => e.id === "ord" ? { ...e, name: "Sales order" } : e);
const revisions = [1, 2].map((number) => ({ number, semantic_hash: "h", published_at: null }));
beforeEach(() => {
  get.mockReset();
  get.mockImplementation(async (path) => {
    if (path === "/data-models/m/content") return draft;
    if (path === "/data-models/m") return { revision: 4, views: [dmView({})] };
    if (path === "/data-models/m/revisions/2") return { semantic: published, views: [dmView({})] };
    if (path === "/data-models/m/revisions/1") return { semantic: { ...published, entities: [] }, views: [dmView({})] };
    throw new Error("Unexpected path");
  });
});
const show = (unsaved = false) => render(<RevisionComparisonDialog modelId="m" revisions={revisions} draftKey="4:v:1" unsaved={unsaved} onClose={vi.fn()} />);
describe("revision comparison dialog", () => {
  it("compares the whole saved draft, expands before/after properties, and filters changes", async () => {
    show();
    await userEvent.click(await screen.findByRole("button", { name: /Sales order/ }));
    expect(screen.getByText("Order")).toBeInTheDocument();
    expect(screen.getAllByText("Sales order").length).toBeGreaterThan(0);
    expect(get.mock.calls.some(([p]) => p === "/data-models/m/content")).toBe(true);
    expect(get.mock.calls.some(([p]) => p.includes("view_id"))).toBe(false);
    await userEvent.type(screen.getByRole("textbox", { name: "Find object or property" }), "no such object");
    expect(screen.getByText("No changes match these filters.")).toBeInTheDocument();
  });
  it("starts compact and keeps filters active while revision selectors and help expand", async () => {
    show();
    await screen.findByRole("button", { name: /Sales order/ });
    expect(screen.queryByRole("combobox", { name: "Baseline" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Read-only comparison of the whole/)).not.toBeInTheDocument();
    await userEvent.type(screen.getByRole("textbox", { name: "Find object or property" }), "Sales");
    await userEvent.click(screen.getByRole("button", { name: "Change revisions" }));
    expect(screen.getByRole("combobox", { name: "Baseline" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Hide revision selectors" }));
    await waitFor(() => expect(screen.queryByRole("combobox", { name: "Baseline" })).not.toBeInTheDocument());
    expect(screen.getByRole("textbox", { name: "Find object or property" })).toHaveValue("Sales");
    expect(screen.getByRole("status")).toHaveTextContent("Showing 1 of 1 changes");
    await userEvent.click(screen.getByRole("button", { name: "About this comparison" }));
    expect(screen.getByText(/Read-only comparison of the whole/)).toBeInTheDocument();
  });

  it("compares two publications and can compare a revision with itself", async () => {
    show();
    await screen.findByRole("button", { name: /Sales order/ });
    await userEvent.click(screen.getByRole("button", { name: "Change revisions" }));
    await userEvent.click(screen.getByRole("combobox", { name: "Compare with" }));
    await userEvent.click(screen.getByRole("option", { name: "Published revision 2" }));
    expect(await screen.findByText("No saved model or view differences.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("combobox", { name: "Baseline" }));
    await userEvent.click(screen.getByRole("option", { name: "Published revision 1" }));
    expect(await screen.findByText("Added: 2")).toBeInTheDocument();
  });
  it("groups table children and keeps model and layout counts independent", async () => {
    const base = get.getMockImplementation()!;
    const changed = structuredClone(draft);
    changed.attributes[0].nullable = true;
    get.mockImplementation(async (path, options) => {
      if (path === "/data-models/m/content") return changed;
      if (path === "/data-models/m") return { revision: 4, views: [dmView({ ord: { x: 50, y: 40, collapsed: false } })] };
      return base(path, options);
    });
    show();
    expect(await screen.findByRole("tab", { name: "Model changes (2)" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Layout changes (1)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Customer.*1 object changes/ }).closest("h3")).toHaveStyle({ position: "sticky", display: "block", top: "0px" });
    expect(screen.getByText("Changed: 2")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: "Layout changes (1)" }));
    expect(screen.getByText("Changed: 1")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Sales order/ })).not.toBeInTheDocument();
    expect(screen.getByText("“Sales order” added to view “Main”.")).toBeInTheDocument();
    expect(screen.queryByText(/Placed objects/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Technical details" }));
    expect(screen.getByText(/Placed objects/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Change revisions" }));
    const header = screen.getByTestId("comparison-header");
    const results = screen.getByTestId("comparison-results");
    expect(header).toContainElement(screen.getByRole("combobox", { name: "Baseline" }));
    expect(header).toContainElement(screen.getByRole("textbox", { name: "Find object or property" }));
    expect(results).not.toContainElement(header);
    expect(results).toHaveStyle({ overflow: "auto" });
    expect(results).toHaveAttribute("tabindex", "0");
  });

  it("shows the empty layout state without clearing model results", async () => {
    show();
    await screen.findByRole("button", { name: /Sales order/ });
    await userEvent.click(screen.getByRole("tab", { name: "Layout changes (0)" }));
    expect(screen.getByText("No saved layout changes between these versions.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: "Model changes (1)" }));
    expect(screen.getByRole("button", { name: /Sales order/ })).toBeInTheDocument();
  });

  it("renders physical column grids and one-sided addition/removal details", async () => {
    const old = structuredClone(published); old.kind = "physical";
    const next = structuredClone(old); next.revision = 4;
    next.attributes = next.attributes.filter((a) => a.id !== "c-email");
    next.attributes.push({ id: "new", entity_id: "cust", name: "phone", logical_type: "text", nullable: true, ordinal: 4, definition: "Contact number" });
    get.mockImplementation(async (path) => {
      if (path === "/data-models/m/content") return next;
      if (path === "/data-models/m") return { revision: 4, views: [dmView({})] };
      return { semantic: old, views: [dmView({})] };
    });
    show();
    await userEvent.click(await screen.findByRole("button", { name: /Customer.*2 object changes/ }));
    expect(screen.getByText("Columns: 2")).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Changed columns" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Details for phone" }));
    const added = screen.getByRole("columnheader", { name: "Added object details" }).closest("table")!;
    expect(within(added).getByText("Contact number")).toBeInTheDocument();
    expect(within(added).getByText("Table")).toBeInTheDocument();
    expect(within(added).queryByText("Not present")).not.toBeInTheDocument();
    expect(within(added).queryByRole("columnheader", { name: "Before (baseline)" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Details for email" }));
    expect(screen.getByRole("columnheader", { name: "Removed object details" })).toBeInTheDocument();
  });

  it("reports matching counts and clears search and change filters without changing revisions", async () => {
    show();
    await screen.findByRole("button", { name: /Sales order/ });
    expect(screen.getByRole("status")).toHaveTextContent("Showing 1 of 1 changes");
    expect(screen.getByRole("button", { name: "Clear filters" })).toBeDisabled();
    await userEvent.type(screen.getByRole("textbox", { name: "Find object or property" }), "no match");
    expect(screen.getByRole("status")).toHaveTextContent("Showing 0 of 1 changes");
    await userEvent.click(screen.getByRole("combobox", { name: "Change type" }));
    await userEvent.click(screen.getByRole("option", { name: "Removed" }));
    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByRole("textbox", { name: "Find object or property" })).toHaveValue("");
    expect(screen.getByRole("combobox", { name: "Change type" })).toHaveTextContent("All changes");
    expect(screen.getByRole("status")).toHaveTextContent("Showing 1 of 1 changes");
    await userEvent.click(screen.getByRole("button", { name: "Change revisions" }));
    expect(screen.getByRole("combobox", { name: "Baseline" })).toHaveTextContent("Published revision 2");
    expect(screen.getByRole("combobox", { name: "Compare with" })).toHaveTextContent("Saved working draft");
    await userEvent.click(screen.getByRole("tab", { name: "Layout changes (0)" }));
    expect(screen.getByRole("status")).toHaveTextContent("Showing 0 of 0 changes");
  });

  it("reports partial matches and counts only the loaded groups", async () => {
    const old = dmContent({ entities: [], attributes: [], keys: [], relationships: [] });
    const next = dmContent({ revision: 4, entities: Array.from({ length: 51 }, (_, n) => ({ id: `e${n}`, name: `Table ${n}`, definition: null })), attributes: [], keys: [], relationships: [] });
    get.mockImplementation(async (path) => {
      if (path === "/data-models/m/content") return next;
      if (path === "/data-models/m") return { revision: 4, views: [] };
      return { semantic: old, views: [] };
    });
    show();
    expect(await screen.findByText("Showing 50 of 51 changes")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Show more changes/ }));
    expect(screen.getByRole("status")).toHaveTextContent("Showing 51 of 51 changes");
    await userEvent.type(screen.getByRole("textbox", { name: "Find object or property" }), "Table 1");
    expect(screen.getByRole("status")).toHaveTextContent("Showing 11 of 51 changes");
    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByRole("status")).toHaveTextContent("Showing 50 of 51 changes");
  });

  it("keeps row values collapsed beneath additional physical column details with consistent labels", async () => {
    const old = structuredClone(published); old.kind = "physical";
    const next = structuredClone(old); next.revision = 4;
    next.attributes[0] = { ...next.attributes[0], logical_type: "identifier", definition: "Validated email", native_type: "VARCHAR(120)" };
    get.mockImplementation(async (path) => {
      if (path === "/data-models/m/content") return next;
      if (path === "/data-models/m") return { revision: 4, views: [dmView({})] };
      return { semantic: old, views: [dmView({})] };
    });
    show();
    await userEvent.click(await screen.findByRole("button", { name: /Customer.*1 object changes/ }));
    await userEvent.click(screen.getByRole("button", { name: "Details for email" }));
    expect(screen.getByText("Additional properties")).toBeInTheDocument();
    expect(screen.getByText("Validated email")).toBeInTheDocument();
    expect(screen.queryByText("Logical type")).not.toBeInTheDocument();
    expect(screen.queryByRole("cell", { name: "Logical mapping" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Values already shown in the row/ }));
    expect(screen.getByRole("cell", { name: "Logical mapping" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Native database type" })).toBeInTheDocument();
    expect(screen.getAllByRole("columnheader", { name: "Before (baseline)" })).toHaveLength(2);
  });

  it("does not compare an inconsistent pair of draft reads", async () => {
    const base = get.getMockImplementation()!;
    get.mockImplementation(async (path, options) => path === "/data-models/m" ? { revision: 5, views: [dmView({})] } : base(path, options));
    show();
    expect(await screen.findByText("The draft changed while loading. Refresh to compare a consistent saved version.")).toBeInTheDocument();
    expect(screen.queryByText("No saved model or view differences.")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Sales order/ })).not.toBeInTheDocument();
  });

  it("shows a load failure without a false no-changes result, and retries", async () => {
    get.mockRejectedValueOnce(new Error("Snapshot unavailable"));
    show(true);
    expect(await screen.findByText("Snapshot unavailable")).toBeInTheDocument();
    expect(screen.queryByText("No saved model or view differences.")).not.toBeInTheDocument();
    expect(screen.getByText(/Some editor changes are not saved/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Refresh comparison" })).toBeEnabled());
    await userEvent.click(screen.getByRole("button", { name: "Refresh comparison" }));
    expect(await screen.findByRole("button", { name: /Sales order/ })).toBeInTheDocument();
  });
});
