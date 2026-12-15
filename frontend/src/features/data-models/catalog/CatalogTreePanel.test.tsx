/**
 * The catalog tree, driven through a small harness that owns the selection
 * the way the explorer page does (per schema, through an updater).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";

vi.mock("@/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/client")>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } };
});

import { api, ApiError } from "@/api/client";
import CatalogTreePanel from "./CatalogTreePanel";
import type { SelectedTable } from "./catalogTree";
import type { CatalogConnectionSummary, CatalogTableRow } from "@/types";

const CONNECTION = {
  id: "conn-1",
  name: "Demo catalog",
  provider: "openmetadata",
  enabled: true,
  configured: true,
  last_check_status: "ok",
  last_check_at: null,
  max_tables: 3,
  schemas: [
    { id: "s-app", fqn: "svc.db.app", name: "app", service: "Demo service", database: "demo_db" },
    { id: "s-ops", fqn: "svc.db.ops", name: "ops", service: "Demo service", database: "demo_db" },
  ],
} as unknown as CatalogConnectionSummary;

const row = (id: string, name: string, table_type: string | null = "Regular"): CatalogTableRow => ({
  id,
  name,
  fqn: `svc.db.app.${name}`,
  table_type,
  column_count: 4,
  foreign_key_count: 1,
  constraints_reported: true,
  catalog_version: null,
  catalog_updated_at: null,
});
const ROWS = [row("r1", "budget_items"), row("r2", "budget_transactions"), row("r3", "users"), row("r4", "budget_view", "View")];
const page = (items: CatalogTableRow[], total: number, schema_total: number, next_cursor: string | null = null) => ({
  schema: { id: "s-app", fqn: "svc.db.app" },
  total,
  schema_total,
  items,
  next_cursor,
  malformed: 0,
  fetched_at: "2026-12-13T10:00:00Z",
});

function respond(path: string) {
  const q = new URL(path, "http://x").searchParams.get("q");
  const items = q ? ROWS.filter((r) => r.name.includes(q)) : ROWS;
  const cursor = new URL(path, "http://x").searchParams.get("cursor");
  const limit = Number(new URL(path, "http://x").searchParams.get("limit"));
  // the bulk select reads two pages of two
  if (limit === 200 && !cursor) return page(items.slice(0, 2), items.length, 129, items.length > 2 ? "c2" : null);
  if (limit === 200 && cursor) return page(items.slice(2), items.length, 129);
  return page(items, items.length, 129);
}

interface HarnessProps {
  max?: number;
  referenced?: SelectedTable[];
  diagramIds?: Set<string>;
  stale?: boolean;
  onOpen?: () => void;
  onActivate?: (id: string) => void;
}

function Harness({ max = 3, referenced = [], diagramIds = new Set(), stale = true, onOpen = () => {}, onActivate }: HarnessProps) {
  const [active, setActive] = useState("s-app");
  const [selections, setSelections] = useState<Map<string, Map<string, SelectedTable>>>(new Map());
  const [parents, setParents] = useState(true);
  return (
    <>
      <CatalogTreePanel
        connection={CONNECTION}
        activeSchemaId={active}
        onActivateSchema={(id) => {
          onActivate?.(id);
          setActive(id);
        }}
        selections={selections}
        onSelectionChange={(schemaId, update) =>
          setSelections((prev) => new Map(prev).set(schemaId, update(prev.get(schemaId) ?? new Map())))
        }
        max={max}
        diagramIds={diagramIds}
        referenced={referenced}
        includeParents={parents}
        onIncludeParents={setParents}
        onOpen={onOpen}
        openLabel="Open diagram"
        stale={stale}
      />
      <output data-testid="picks">{[...(selections.get(active)?.keys() ?? [])].sort().join(",")}</output>
      <output data-testid="parents">{String(parents)}</output>
    </>
  );
}

const picks = () => screen.getByTestId("picks").textContent;

beforeEach(() => {
  vi.mocked(api.get).mockReset().mockImplementation(async (p: string) => respond(p));
});

describe("CatalogTreePanel", () => {
  it("shows the catalog's own levels and files views apart from tables", async () => {
    render(<Harness />);
    const tree = screen.getByRole("tree", { name: "Catalog tree" });
    expect(within(tree).getByText("Demo catalog")).toBeInTheDocument();
    expect(within(tree).getByText("Demo service")).toBeInTheDocument();
    expect(within(tree).getByText("demo_db")).toBeInTheDocument();
    expect(screen.getByTestId("catalog-schema-s-app")).toHaveAttribute("aria-selected", "true");
    expect(await within(tree).findByText("budget_items")).toBeInTheDocument();
    expect(within(tree).getByText("Views")).toBeInTheDocument();
    expect(screen.getByTestId("catalog-match-count")).toHaveTextContent("4 tables in schema");
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/catalog/connections/conn-1/tables?schema=s-app&limit=100", expect.anything());
  });

  it("says how many tables match out of how many the schema holds", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await screen.findByText("users");
    await user.type(screen.getByRole("textbox"), "budget");
    await waitFor(() => expect(screen.getByTestId("catalog-match-count")).toHaveTextContent("3 matching tables out of 129"));
    expect(screen.queryByText("users")).toBeNull();
    await user.type(screen.getByRole("textbox"), "zzz");
    expect(await screen.findByTestId("catalog-no-match")).toHaveTextContent("No tables match “budgetzzz”.");
    await user.click(screen.getByRole("button", { name: "Clear the search" }));
    expect(await screen.findByText("users")).toBeInTheDocument();
  });

  it("keeps a pick across a search and a schema switch, and toggles it off", async () => {
    const user = userEvent.setup();
    const onActivate = vi.fn();
    render(<Harness onActivate={onActivate} />);
    await user.click(await screen.findByText("users"));
    expect(picks()).toBe("r3");
    await user.type(screen.getByRole("textbox"), "budget");
    await waitFor(() => expect(screen.queryByText("users")).toBeNull());
    expect(picks()).toBe("r3");
    await user.click(screen.getByTestId("catalog-schema-s-ops"));
    expect(onActivate).toHaveBeenCalledWith("s-ops");
    expect(picks()).toBe("");
    await user.click(screen.getByTestId("catalog-schema-s-app"));
    expect(picks()).toBe("r3");
    expect(screen.getByTestId("catalog-schema-s-app")).toHaveTextContent("1");
  });

  it("selects every match across pages, up to the diagram limit", async () => {
    const user = userEvent.setup();
    render(<Harness max={3} />);
    await screen.findByText("users");
    const all = screen.getByTestId("catalog-select-matching");
    expect(all).toHaveTextContent("Select all (3)");
    await user.click(all);
    await waitFor(() => expect(picks()).toBe("r1,r2,r3"));
    const calls = vi.mocked(api.get).mock.calls.map((c) => c[0]);
    expect(calls).toContain("/catalog/connections/conn-1/tables?schema=s-app&limit=200");
    expect(calls).toContain("/catalog/connections/conn-1/tables?schema=s-app&limit=200&cursor=c2");
    expect(screen.getByText("limit of 3 reached")).toBeInTheDocument();
    expect(screen.getByText("budget_view").closest("[role='treeitem']")).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByTestId("catalog-select-matching")).toBeDisabled();
  });

  it("selects only the matches of the current search", async () => {
    const user = userEvent.setup();
    render(<Harness max={10} />);
    await screen.findByText("users");
    await user.type(screen.getByRole("textbox"), "budget");
    await waitFor(() => expect(screen.getByTestId("catalog-select-matching")).toHaveTextContent("Select matching (3)"));
    await user.click(screen.getByTestId("catalog-select-matching"));
    await waitFor(() => expect(picks()).toBe("r1,r2,r4"));
  });

  it("says why a bulk select failed", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await screen.findByText("users");
    vi.mocked(api.get).mockRejectedValueOnce(new ApiError("Catalog unavailable", 502, {}));
    await user.click(screen.getByTestId("catalog-select-matching"));
    expect(await screen.findByText("Catalog unavailable")).toBeInTheDocument();
    expect(picks()).toBe("");
  });

  it("adds the referenced tables not yet picked", async () => {
    const user = userEvent.setup();
    render(<Harness max={5} referenced={[{ id: "r3", name: "users" }, { id: "r9", name: "audit" }]} />);
    await user.click(await screen.findByText("users"));
    const add = screen.getByTestId("catalog-add-referenced");
    expect(add).toHaveTextContent("Add referenced (1)");
    await user.click(add);
    expect(picks()).toBe("r3,r9");
    expect(screen.getByTestId("catalog-add-referenced")).toBeDisabled();
  });

  it("shows only the picks when asked, and clears them", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(await screen.findByText("users"));
    await user.click(screen.getByRole("checkbox", { name: "Show selected only" }));
    const tree = screen.getByRole("tree");
    expect(within(tree).getByText("users")).toBeInTheDocument();
    expect(within(tree).queryByText("budget_items")).toBeNull();
    await user.click(screen.getByTestId("catalog-clear"));
    expect(picks()).toBe("");
    expect(screen.getByText("No tables selected in this schema.")).toBeInTheDocument();
    expect(screen.getByTestId("catalog-clear")).toBeDisabled();
  });

  it("marks tables in the open diagram and opens only when the selection changed", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    const { unmount } = render(<Harness diagramIds={new Set(["r1"])} stale={false} onOpen={onOpen} />);
    const item = (await screen.findByText("budget_items")).closest("[role='treeitem']") as HTMLElement;
    expect(within(item).getByTestId("in-diagram")).toBeInTheDocument();
    expect(screen.getAllByTestId("in-diagram")).toHaveLength(1);
    await user.click(screen.getByText("users"));
    expect(screen.getByTestId("catalog-open")).toBeDisabled();
    unmount();
    render(<Harness stale onOpen={onOpen} />);
    expect(screen.getByTestId("catalog-open")).toBeDisabled(); // nothing picked yet
    await user.click(await screen.findByText("users"));
    await user.click(screen.getByTestId("catalog-open"));
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it("switches referenced parents on and off", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("checkbox", { name: "Include referenced parents" }));
    expect(screen.getByTestId("parents")).toHaveTextContent("false");
  });

  it("says when the schema may not be read", async () => {
    vi.mocked(api.get).mockRejectedValue(new ApiError("Forbidden", 403, {}));
    render(<Harness />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });
});
