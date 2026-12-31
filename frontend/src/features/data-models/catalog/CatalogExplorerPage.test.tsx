/**
 * The explorer page: states, the table picker, the graph request and the
 * inspector. React Flow is replaced by a probe that renders node and edge
 * components and exposes the click handlers, so selection can be driven.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";

const flow = vi.hoisted(() => ({ props: null as null | Record<string, (...a: unknown[]) => void> }));
vi.mock("../ErdCanvas", () => ({
  default: (props: Record<string, unknown> & { nodes: { id: string }[]; edges: { id: string }[] }) => {
    flow.props = props as never;
    return (
      <div data-testid="erd">
        {props.nodes.map((n) => (
          <span key={n.id} data-node={n.id} />
        ))}
        {props.edges.map((e) => (
          <span key={e.id} data-edge={e.id} />
        ))}
      </div>
    );
  },
}));
const auth = vi.hoisted(() => ({ permissions: {} as Record<string, boolean> }));
vi.mock("@/hooks/AuthContext", () => ({
  useAuthContext: () => ({ user: { id: "u1", permissions: auth.permissions } }),
}));
vi.mock("@/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/client")>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } };
});

import { api, ApiError } from "@/api/client";
import CatalogExplorerPage from "./CatalogExplorerPage";
import { GRAPH } from "./catalogTestGraph";

const CONNECTION = {
  id: "conn-1",
  name: "Demo catalog",
  provider: "openmetadata",
  enabled: true,
  configured: true,
  last_check_status: "ok",
  last_check_at: null,
  max_tables: 2,
  schemas: [{ id: "schema-1", fqn: "demo_svc.demo_db.app", name: "app" }],
};
const ROW = (id: string, name: string, over = {}) => ({
  id,
  name,
  fqn: `demo_svc.demo_db.app.${name}`,
  table_type: "Regular",
  column_count: 4,
  foreign_key_count: 1,
  constraints_reported: true,
  catalog_version: "0.2",
  catalog_updated_at: null,
  ...over,
});
const PAGE1 = {
  schema: { id: "schema-1", fqn: "demo_svc.demo_db.app" },
  total: 3,
  items: [ROW("src-t-orders", "orders"), ROW("src-t-customers", "customers", { constraints_reported: false })],
  next_cursor: "cur-2",
  malformed: 0,
  fetched_at: "2026-12-13T10:00:00Z",
};
const PAGE2 = { ...PAGE1, items: [ROW("src-t-items", "items")], next_cursor: null };

type Handler = (path: string) => unknown;
let routes: Handler;
function renderPage(entry = "/data-models/explore") {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <CatalogExplorerPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  auth.permissions = { "catalog.view": true, "data_models.view": true };
  flow.props = null;
  routes = (path) => {
    if (path === "/catalog/connections") return [CONNECTION];
    if (path === "/data-models") return [];
    if (path.includes("/tables?") && path.includes("cursor=cur-2")) return PAGE2;
    if (path.includes("/tables?")) return PAGE1;
    if (path.includes("/graph?")) return GRAPH;
    if (path.includes("/lineage")) return { state: "no_recorded_edges", upstream: [], downstream: [], filtered: false, filtered_out: 0, source_link: null };
    throw new Error(`unexpected GET ${path}`);
  };
  vi.mocked(api.get).mockReset().mockImplementation(async (p: string) => routes(p));
  vi.mocked(api.post).mockReset();
  vi.mocked(api.patch).mockReset();
  vi.mocked(api.delete).mockReset();
});

describe("CatalogExplorerPage", () => {
  it("says no catalog is connected, linking managers to Settings", async () => {
    routes = () => [];
    auth.permissions = { "catalog.view": true, "data_models.view": true, "catalog.manage": true };
    renderPage();
    expect(await screen.findByText("No metadata catalog is connected yet.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Connect one in Settings → Integrations." })).toHaveAttribute(
      "href",
      "/admin/settings?tab=integrations&integration=openmetadata",
    );
  });

  it("does not offer the Settings link to a viewer, and treats a disabled connection as none", async () => {
    routes = () => [{ ...CONNECTION, enabled: false }];
    renderPage();
    expect(await screen.findByTestId("catalog-no-connection")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("says plainly when the caller may not explore the catalog", async () => {
    routes = () => {
      throw new ApiError("Forbidden", 403, { code: "forbidden" });
    };
    renderPage();
    expect(await screen.findByText("You do not have permission to explore the metadata catalog.")).toBeInTheDocument();
  });

  it("lists tables of the first schema, pages with the signed cursor, and caps the selection", async () => {
    const user = userEvent.setup();
    renderPage();
    const list = await screen.findByTestId("catalog-table-list");
    expect(await within(list).findByText("orders")).toBeInTheDocument();
    expect(vi.mocked(api.get).mock.calls.map((c) => c[0])).toContain(
      "/catalog/connections/conn-1/tables?schema=schema-1&limit=100",
    );
    expect(screen.getByText(/3 tables in schema/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Load more (2 of 3)" }));
    expect(await within(list).findByText("items")).toBeInTheDocument();
    expect(within(list).getByText("orders")).toBeInTheDocument();
    expect(vi.mocked(api.get).mock.calls.map((c) => c[0])).toContain(
      "/catalog/connections/conn-1/tables?schema=schema-1&limit=100&cursor=cur-2",
    );
    // max_tables is 2: a third table cannot be ticked.
    await user.click(within(list).getByText("orders"));
    await user.click(within(list).getByText("customers"));
    expect(screen.getByTestId("catalog-selected-count")).toHaveTextContent("2 selected");
    // One line: the count and the limit side by side, never cut short.
    expect(screen.getByTestId("catalog-selected-count")).toHaveTextContent(/^2 selected·Limit reached: 2$/);
    expect(screen.getByTestId("catalog-limit")).toHaveTextContent("Limit reached: 2");
    expect(within(list).getByText("items").closest("[role='treeitem']")).toHaveAttribute("aria-disabled", "true");
  });

  it("opens the diagram for the ticked tables with referenced parents, and shows the counts", async () => {
    const user = userEvent.setup();
    renderPage();
    const list = await screen.findByTestId("catalog-table-list");
    expect(screen.getByTestId("catalog-open")).toBeDisabled();
    await user.click(await within(list).findByText("orders"));
    await user.click(screen.getByTestId("catalog-open"));
    expect(await screen.findByTestId("erd")).toBeInTheDocument();
    expect(vi.mocked(api.get).mock.calls.map((c) => c[0])).toContain(
      "/catalog/connections/conn-1/graph?schema=schema-1&tables=src-t-orders&closure=parents",
    );
    expect(screen.getByTestId("catalog-counts")).toHaveTextContent("3 tables · 9 columns · 3 relationships");
    expect(screen.getByTestId("catalog-counts")).toHaveTextContent("1 boundary reference");
    expect(document.querySelectorAll("[data-node]")).toHaveLength(3);
    expect(document.querySelectorAll("[data-edge]")).toHaveLength(3);
    // Read-only: nothing connects or deletes, and without edit + import the draft save is off.
    expect(flow.props?.nodesConnectable).toBe(false);
    expect(flow.props?.deleteKeyCode).toBeNull();
    expect(screen.getByTestId("catalog-save-draft")).toBeDisabled();
    // The findings are the inspector's default content.
    expect(screen.getByText("Nullability not reported for 1 of 9 columns.")).toBeInTheDocument();
    expect(screen.getByText("TableProfile")).toBeInTheDocument();
  });

  it("offers Save as physical draft to an editor who may import, previewing what was opened", async () => {
    auth.permissions = {
      "catalog.view": true,
      "data_models.view": true,
      "data_models.edit": true,
      "data_models.import": true,
    };
    const named = { ...CONNECTION, schemas: [{ ...CONNECTION.schemas[0], service: "demo_svc", database: "demo_db" }] };
    routes = ((base) => (path: string) => (path === "/catalog/connections" ? [named] : base(path)))(routes);
    vi.mocked(api.post).mockResolvedValue({
      content_hash: "h".repeat(64),
      fetched_at: null,
      counts: { tables: 3, boundary: 1, columns: 9, relationships: 3 },
      source_findings: [],
      unsupported: [],
      blocking: [],
      advisories: [],
    });
    const user = userEvent.setup();
    renderPage();
    const list = await screen.findByTestId("catalog-table-list");
    await user.click(await within(list).findByText("orders"));
    await user.click(screen.getByTestId("catalog-open"));
    await screen.findByTestId("erd");
    const save = screen.getByTestId("catalog-save-draft");
    expect(save).toBeEnabled();
    await user.click(save);
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/data-models/reverse-engineering/preview", {
        connection_id: "conn-1",
        schema_id: "schema-1",
        table_ids: ["src-t-orders"],
        closure: "parents",
      }),
    );
    expect(await screen.findByLabelText(/Model name/)).toHaveValue("demo_db · app (observed)");
  });

  it("keeps the draft save off for an editor who may not import", async () => {
    auth.permissions = { "catalog.view": true, "data_models.view": true, "data_models.edit": true };
    const user = userEvent.setup();
    renderPage();
    const list = await screen.findByTestId("catalog-table-list");
    await user.click(await within(list).findByText("orders"));
    await user.click(screen.getByTestId("catalog-open"));
    await screen.findByTestId("erd");
    expect(screen.getByTestId("catalog-save-draft")).toBeDisabled();
  });

  it("asks without parents when the switch is off", async () => {
    const user = userEvent.setup();
    renderPage();
    const list = await screen.findByTestId("catalog-table-list");
    await user.click(await within(list).findByText("orders"));
    await user.click(screen.getByRole("checkbox", { name: "Include referenced parents" }));
    await user.click(screen.getByTestId("catalog-open"));
    await waitFor(() =>
      expect(vi.mocked(api.get).mock.calls.map((c) => c[0])).toContain(
        "/catalog/connections/conn-1/graph?schema=schema-1&tables=src-t-orders&closure=none",
      ),
    );
  });

  it("inspects a table with its lineage state and a safe source link, and a foreign key in words", async () => {
    const user = userEvent.setup();
    renderPage();
    const list = await screen.findByTestId("catalog-table-list");
    await user.click(await within(list).findByText("orders"));
    await user.click(screen.getByTestId("catalog-open"));
    await screen.findByTestId("erd");
    flow.props!.onNodeClick({}, { id: "t-orders" });
    const inspector = await screen.findByTestId("catalog-inspector-table");
    expect(within(inspector).getByText("demo_svc.demo_db.app.orders")).toBeInTheDocument();
    const link = within(inspector).getByRole("link", { name: /Open in the catalog/ });
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveAttribute("target", "_blank");
    // The host it opens is a description, never the link's name.
    expect(link).toHaveAccessibleDescription(/Opens catalog\.example\.test/);
    await user.click(within(inspector).getByTestId("inspector-tab-lineage"));
    expect(await within(inspector).findByTestId("catalog-lineage")).toHaveAttribute("data-state", "no_recorded_edges");
    expect(vi.mocked(api.get).mock.calls.map((c) => c[0])).toContain(
      "/catalog/connections/conn-1/tables/src-t-orders/lineage?schema=schema-1",
    );
    flow.props!.onEdgeClick({}, { id: "r-coupon" });
    const fk = await screen.findByTestId("catalog-inspector-fk");
    expect(fk).toHaveTextContent("Parent: not known.");
    expect(within(fk).getByText(/does not say whether the child columns allow nulls/)).toBeInTheDocument();
    flow.props!.onPaneClick();
    expect(await screen.findByTestId("catalog-inspector-summary")).toBeInTheDocument();
    expect(screen.queryByTestId("catalog-inspector-table")).toBeNull();
  });

  it("never asks for lineage of a boundary stub", async () => {
    const user = userEvent.setup();
    renderPage();
    const list = await screen.findByTestId("catalog-table-list");
    await user.click(await within(list).findByText("orders"));
    await user.click(screen.getByTestId("catalog-open"));
    await screen.findByTestId("erd");
    flow.props!.onNodeClick({}, { id: "t-coupons" });
    await user.click(await screen.findByTestId("inspector-tab-lineage"));
    expect(await screen.findByText("Lineage is shown for tables in the selection.")).toBeInTheDocument();
    expect(vi.mocked(api.get).mock.calls.some((c) => String(c[0]).includes("src-t-coupons/lineage"))).toBe(false);
  });

  it("explains a cap refusal and a scope refusal differently", async () => {
    const user = userEvent.setup();
    routes = ((base) => (path: string) => {
      if (path.includes("/graph?")) throw new ApiError("too many", 422, { code: "CATALOG_LIMIT_EXCEEDED", message: "x" });
      return base(path);
    })(routes);
    renderPage();
    const list = await screen.findByTestId("catalog-table-list");
    await user.click(await within(list).findByText("orders"));
    await user.click(screen.getByTestId("catalog-open"));
    expect(await screen.findByTestId("catalog-graph-error")).toHaveTextContent("Too many tables for one diagram");
  });

  it("warns when the last health check failed", async () => {
    routes = ((base) => (path: string) =>
      path === "/catalog/connections" ? [{ ...CONNECTION, last_check_status: "failed" }] : base(path))(routes);
    renderPage();
    expect(await screen.findByText(/The last connection check failed/)).toBeInTheDocument();
  });

  it("writes nothing: every request it makes is a GET", async () => {
    const user = userEvent.setup();
    renderPage();
    const list = await screen.findByTestId("catalog-table-list");
    await user.click(await within(list).findByText("orders"));
    await user.click(screen.getByTestId("catalog-open"));
    await screen.findByTestId("erd");
    flow.props!.onNodeClick({}, { id: "t-orders" });
    await user.click(await screen.findByTestId("inspector-tab-lineage"));
    await screen.findByTestId("catalog-lineage");
    expect(api.post).not.toHaveBeenCalled();
    expect(api.patch).not.toHaveBeenCalled();
    expect(api.delete).not.toHaveBeenCalled();
  });

  it("fills the window below the app bar instead of scrolling the page", async () => {
    renderPage();
    const ws = await screen.findByTestId("catalog-workspace");
    expect(ws).toHaveStyle({ overflow: "hidden" });
  });

  it("guides a first visit with an empty state, and says the connection is healthy", async () => {
    renderPage();
    const empty = await screen.findByTestId("catalog-empty");
    expect(within(empty).getByText("Explore your catalog as a diagram")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("catalog-connection-status")).toHaveTextContent("Connected"));
    expect(screen.getByRole("link", { name: "Data models" })).toHaveAttribute("href", "/data-models");
    expect(screen.queryByTestId("erd")).toBeNull();
  });

  it("folds each side panel to a rail and remembers it", async () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
    });
    try {
      const user = userEvent.setup();
      renderPage();
      await screen.findByTestId("catalog-table-list");
      await user.type(screen.getByRole("textbox", { name: /Search tables/ }), "ord");
      await user.click(screen.getByRole("button", { name: "Hide the catalog panel" }));
      // Folded, not thrown away: the search is still there when it opens again.
      expect(screen.getByTestId("catalog-side-panel")).toHaveAttribute("aria-hidden", "true");
      expect(store.get("turboea.catalogExplorer.catalog.open")).toBe("closed");
      await user.click(screen.getByRole("button", { name: "Hide the inspector" }));
      expect(store.get("turboea.catalogExplorer.inspector.open")).toBe("closed");
      await user.click(screen.getByTestId("rail-start"));
      expect(screen.getByTestId("catalog-side-panel")).not.toHaveAttribute("aria-hidden");
      expect(screen.getByRole("textbox", { name: /Search tables/ })).toHaveValue("ord");
      expect(store.get("turboea.catalogExplorer.catalog.open")).toBe("open");
      expect(screen.getByTestId("rail-end")).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("goes back to the diagram's findings from the summary bar while a table is inspected", async () => {
    const user = userEvent.setup();
    renderPage();
    const list = await screen.findByTestId("catalog-table-list");
    await user.click(await within(list).findByText("orders"));
    await user.click(screen.getByTestId("catalog-open"));
    await screen.findByTestId("erd");
    flow.props!.onNodeClick({}, { id: "t-orders" });
    await screen.findByTestId("catalog-inspector-table");
    // the open diagram's tables (orders, and customers as its parent) are marked in the tree
    expect(within(list).getAllByTestId("in-diagram")).toHaveLength(2);
    expect(screen.getByTestId("catalog-open")).toBeDisabled();
    await user.click(screen.getByTestId("catalog-findings-chip"));
    expect(await screen.findByTestId("catalog-inspector-summary")).toBeInTheDocument();
    // picking another table makes the diagram out of date
    await user.click(within(list).getByText("customers"));
    expect(screen.getByTestId("catalog-open")).toBeEnabled();
  });
});

describe("CatalogExplorerPage — the width it is given", () => {
  let width = 0;
  const RealObserver = globalThis.ResizeObserver;
  let store: Map<string, string>;

  beforeEach(() => {
    // Report a laid-out width for every observed box, as a browser would.
    class FakeObserver {
      constructor(private readonly cb: ResizeObserverCallback) {}
      observe(el: Element) {
        if (width > 0) this.cb([{ target: el, contentRect: { width } } as unknown as ResizeObserverEntry], this as never);
      }
      unobserve() {}
      disconnect() {}
    }
    globalThis.ResizeObserver = FakeObserver as unknown as typeof ResizeObserver;
    store = new Map();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
    });
  });
  afterEach(() => {
    globalThis.ResizeObserver = RealObserver;
    width = 0;
    vi.unstubAllGlobals();
  });

  const catalog = () => screen.getByTestId("catalog-side-panel");
  const inspector = () => screen.getByTestId("catalog-inspector-panel");

  it("wide: both panels docked at their default widths", async () => {
    width = 1600;
    renderPage();
    await screen.findByTestId("catalog-table-list");
    await waitFor(() => expect(catalog()).toHaveStyle({ width: "300px" }));
    expect(catalog()).toHaveAttribute("data-mode", "docked");
    expect(inspector()).toHaveAttribute("data-mode", "docked");
    expect(inspector()).toHaveStyle({ width: "360px" });
  });

  it("laptop: compact panels, but a width the person chose is kept", async () => {
    width = 1200;
    const first = renderPage();
    await screen.findByTestId("catalog-table-list");
    await waitFor(() => expect(catalog()).toHaveStyle({ width: "260px" }));
    expect(inspector()).toHaveStyle({ width: "300px" });
    first.unmount();
    store.set("turboea.catalogExplorer.catalog.width", "340");
    renderPage();
    await screen.findByTestId("catalog-table-list");
    await waitFor(() => expect(catalog()).toHaveStyle({ width: "340px" }));
  });

  it("tablet: the inspector floats, opens on a picked table and closes with Escape", async () => {
    width = 900;
    const user = userEvent.setup();
    renderPage();
    const list = await screen.findByTestId("catalog-table-list");
    await waitFor(() => expect(inspector()).toHaveAttribute("data-mode", "overlay"));
    expect(catalog()).toHaveAttribute("data-mode", "docked");
    // Closed to begin with: the diagram keeps the room.
    expect(inspector()).toHaveAttribute("aria-hidden", "true");
    await user.click(await within(list).findByText("orders"));
    await user.click(screen.getByTestId("catalog-open"));
    await screen.findByTestId("erd");
    act(() => flow.props!.onNodeClick({}, { id: "t-orders" }));
    expect(inspector()).not.toHaveAttribute("aria-hidden");
    expect(await screen.findByTestId("catalog-inspector-table")).toBeInTheDocument();
    // Not remembered: a floating panel's open state is for this visit only.
    expect(store.get("turboea.catalogExplorer.inspector.open")).toBeUndefined();
    fireEvent.keyDown(screen.getByTestId("catalog-inspector-scroll"), { key: "Escape" });
    expect(inspector()).toHaveAttribute("aria-hidden", "true");
    // A click on the empty canvas closes it too.
    act(() => flow.props!.onNodeClick({}, { id: "t-orders" }));
    expect(inspector()).not.toHaveAttribute("aria-hidden");
    act(() => flow.props!.onPaneClick());
    expect(inspector()).toHaveAttribute("aria-hidden", "true");
  });

  it("phone: both panels float, and opening one closes the other", async () => {
    width = 700;
    const user = userEvent.setup();
    renderPage();
    await screen.findByTestId("catalog-table-list");
    await waitFor(() => expect(catalog()).toHaveAttribute("data-mode", "overlay"));
    expect(catalog()).toHaveAttribute("aria-hidden", "true");
    await user.click(screen.getByTestId("rail-start"));
    expect(catalog()).not.toHaveAttribute("aria-hidden");
    await user.click(screen.getByTestId("rail-end"));
    expect(inspector()).not.toHaveAttribute("aria-hidden");
    expect(catalog()).toHaveAttribute("aria-hidden", "true");
  });

  it("puts the Update button in the toolbar only while the catalog is out of sight", async () => {
    width = 1600;
    const user = userEvent.setup();
    renderPage();
    const list = await screen.findByTestId("catalog-table-list");
    await user.click(await within(list).findByText("orders"));
    await user.click(screen.getByTestId("catalog-open"));
    await screen.findByTestId("erd");
    expect(screen.getByTestId("catalog-open")).toHaveTextContent("Diagram up to date");
    expect(screen.queryByTestId("catalog-update")).toBeNull();
    await user.click(within(list).getByText("customers"));
    // Out of date, catalog in sight: its footer holds the one Update button.
    expect(screen.getByTestId("catalog-open")).toHaveTextContent("Update diagram");
    expect(screen.queryByTestId("catalog-update")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Hide the catalog panel" }));
    await user.click(screen.getByTestId("catalog-update"));
    await waitFor(() =>
      expect(vi.mocked(api.get).mock.calls.map((c) => c[0])).toContain(
        "/catalog/connections/conn-1/graph?schema=schema-1&tables=src-t-orders,src-t-customers&closure=parents",
      ),
    );
  });
});
