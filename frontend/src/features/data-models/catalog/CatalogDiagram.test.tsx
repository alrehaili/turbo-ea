/**
 * The diagram workspace: its toolbar and what it hands the canvas. React Flow's
 * canvas is replaced by a probe that keeps the props it was given; the viewport
 * helpers are spies.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Edge, Node } from "@xyflow/react";

type CanvasProps = {
  nodes: Node<PhysicalNodeData>[];
  edges: Edge<PhysicalEdgeData>[];
  showMiniMap: boolean;
  showControls: boolean;
  nodesConnectable: boolean;
  deleteKeyCode: string | null;
  onNodeClick: (e: unknown, n: { id: string }) => void;
  onEdgeClick: (e: unknown, e2: { id: string }) => void;
  onPaneClick: () => void;
  onNodesChange: (changes: unknown[]) => void;
};
const canvas = vi.hoisted(() => ({ props: null as unknown as CanvasProps }));
vi.mock("../ErdCanvas", () => ({
  default: (props: CanvasProps) => {
    canvas.props = props;
    return <div className="react-flow__viewport" data-testid="erd" />;
  },
}));
const view = vi.hoisted(() => ({
  zoomIn: vi.fn(),
  zoomOut: vi.fn(),
  fitView: vi.fn(),
  fitBounds: vi.fn(),
  getNodes: vi.fn(() => [{ id: "t-orders", position: { x: 0, y: 0 }, width: 380, height: 200, data: {} }]),
}));
vi.mock("@xyflow/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@xyflow/react")>()),
  useReactFlow: () => view,
}));
const toPng = vi.hoisted(() => vi.fn(async () => "data:image/png;base64,AAAA"));
vi.mock("html-to-image", () => ({ toPng }));

import CatalogDiagram from "./CatalogDiagram";
import { physicalNodeCallbacks } from "./PhysicalTableNode";
import { GRAPH } from "./catalogTestGraph";
import type { PhysicalEdgeData, PhysicalNodeData } from "./catalogGraphAdapter";

let store: Map<string, string>;
beforeEach(() => {
  store = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
  });
  for (const f of Object.values(view)) f.mockClear();
  toPng.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

function setup(
  over: { stale?: boolean; canOpen?: boolean; selTable?: string | null; showUpdate?: boolean; graph?: typeof GRAPH; onPaneClick?: () => void } = {},
) {
  const props = {
    graph: over.graph ?? GRAPH,
    selTable: over.selTable ?? null,
    selRel: null,
    onSelectTable: vi.fn(),
    onSelectRelationship: vi.fn(),
    onOpen: vi.fn(),
    openLabel: "Update diagram",
    canOpen: over.canOpen ?? true,
    stale: over.stale ?? true,
    showUpdate: over.showUpdate ?? true,
    onPaneClick: over.onPaneClick,
    positionsRef: { current: () => ({}) },
  };
  const r = render(<CatalogDiagram {...props} />);
  return { ...r, props };
}

const node = (id: string) => canvas.props.nodes.find((n) => n.id === id)!;
const toolbar = () => screen.getByTestId("catalog-diagram-toolbar");

describe("CatalogDiagram", () => {
  it("draws every table and key read-only, without the canvas's own controls", () => {
    setup();
    expect(canvas.props.nodes).toHaveLength(3);
    expect(canvas.props.edges).toHaveLength(3);
    expect(canvas.props.nodesConnectable).toBe(false);
    expect(canvas.props.deleteKeyCode).toBeNull();
    expect(canvas.props.showControls).toBe(false);
    // Three tables fit on screen: no minimap until the person asks for one.
    expect(canvas.props.showMiniMap).toBe(false);
    expect(node("t-orders").data.columns).toHaveLength(4);
  });

  it("updates the diagram only when the selection changed and it may", async () => {
    const user = userEvent.setup();
    const { props, unmount } = setup({ stale: true });
    await user.click(screen.getByTestId("catalog-update"));
    expect(props.onOpen).toHaveBeenCalledOnce();
    unmount();
    // Up to date: the status is the catalog footer's; the toolbar carries no second copy.
    const current = setup({ stale: false });
    expect(screen.queryByTestId("catalog-update")).toBeNull();
    current.unmount();
    // Nothing selected: nothing to open.
    const empty = setup({ canOpen: false });
    expect(screen.queryByTestId("catalog-update")).toBeNull();
    empty.unmount();
    // The catalog's footer is in sight: it holds the button, not the toolbar.
    setup({ showUpdate: false });
    expect(screen.queryByTestId("catalog-update")).toBeNull();
  });

  it("tells the page when the empty canvas is clicked, after clearing the selection", () => {
    const onPaneClick = vi.fn();
    const { props } = setup({ onPaneClick });
    act(() => canvas.props.onPaneClick());
    expect(props.onSelectTable).toHaveBeenCalledWith(null);
    expect(props.onSelectRelationship).toHaveBeenCalledWith(null);
    expect(onPaneClick).toHaveBeenCalledOnce();
  });

  it("shows the minimap by itself only for a larger diagram, and a stored choice wins", () => {
    const tables = Array.from({ length: 8 }, (_, i) => ({ ...GRAPH.tables[0], id: `t-${i}`, source_id: `s-${i}`, name: `table_${i}` }));
    const big = { ...GRAPH, tables, relationships: [] };
    const first = setup({ graph: big });
    expect(canvas.props.showMiniMap).toBe(true);
    expect(screen.getByTestId("catalog-minimap")).toHaveAttribute("aria-label", "Minimap (shown automatically for larger diagrams)");
    first.unmount();
    store.set("turboea.catalogExplorer.minimap", "0");
    setup({ graph: big });
    expect(canvas.props.showMiniMap).toBe(false);
    expect(screen.getByTestId("catalog-minimap")).toHaveAttribute("aria-label", "Minimap");
  });

  it("switches the display mode, remembers it, and never changes the graph", async () => {
    const user = userEvent.setup();
    const before = JSON.stringify(GRAPH);
    setup();
    const modes = screen.getByTestId("catalog-display-mode");
    await user.click(within(modes).getByRole("button", { name: /Keys/ }));
    expect(node("t-orders").data.columns.map((c) => c.name)).toEqual(["id", "customer_id", "coupon_id"]);
    expect(node("t-orders").data.hiddenColumns).toBe(1);
    expect(store.get("turboea.catalogExplorer.displayMode")).toBe("keys");
    await user.click(within(modes).getByRole("button", { name: /Tables/ }));
    expect(node("t-orders").data.columns).toEqual([]);
    expect(JSON.stringify(GRAPH)).toBe(before);
  });

  it("opens in the mode chosen last time", () => {
    store.set("turboea.catalogExplorer.displayMode", "tables");
    store.set("turboea.catalogExplorer.minimap", "0");
    store.set("turboea.catalogExplorer.labels", "1");
    setup();
    expect(within(screen.getByTestId("catalog-display-mode")).getByRole("button", { name: /Tables/ })).toHaveAttribute("aria-pressed", "true");
    expect(canvas.props.showMiniMap).toBe(false);
    expect(canvas.props.edges.every((e) => e.data?.showLabel)).toBe(true);
  });

  it("turns the minimap and the key labels on and off, remembering each", async () => {
    const user = userEvent.setup();
    setup();
    expect(canvas.props.showMiniMap).toBe(false);
    await user.click(screen.getByTestId("catalog-minimap"));
    expect(canvas.props.showMiniMap).toBe(true);
    expect(store.get("turboea.catalogExplorer.minimap")).toBe("1");
    expect(screen.getByTestId("catalog-minimap")).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByTestId("catalog-minimap"));
    expect(canvas.props.showMiniMap).toBe(false);
    expect(store.get("turboea.catalogExplorer.minimap")).toBe("0");
    expect(screen.getByTestId("catalog-minimap")).toHaveAttribute("aria-pressed", "false");
    expect(canvas.props.edges.some((e) => e.data?.showLabel)).toBe(false);
    await user.click(screen.getByTestId("catalog-labels"));
    expect(canvas.props.edges.every((e) => e.data?.showLabel)).toBe(true);
    expect(store.get("turboea.catalogExplorer.labels")).toBe("1");
  });

  it("zooms and fits through the viewport", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(within(toolbar()).getByRole("button", { name: "Zoom in" }));
    await user.click(within(toolbar()).getByRole("button", { name: "Zoom out" }));
    expect(view.zoomIn).toHaveBeenCalledOnce();
    expect(view.zoomOut).toHaveBeenCalledOnce();
    vi.useFakeTimers();
    try {
      act(() => screen.getByTestId("catalog-fit").click());
      act(() => vi.advanceTimersByTime(50));
      expect(view.fitBounds).toHaveBeenCalledWith(
        expect.objectContaining({ width: expect.any(Number), height: expect.any(Number) }),
        expect.objectContaining({ padding: 0.08 }),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps a table where it was dragged, hands that layout on, and auto layout puts it back", async () => {
    const user = userEvent.setup();
    const { props } = setup();
    const laidOut = node("t-orders").position;
    act(() => canvas.props.onNodesChange([{ id: "t-orders", type: "position", position: { x: 999, y: 777 } }]));
    expect(node("t-orders").position).toEqual({ x: 999, y: 777 });
    expect(props.positionsRef.current()["t-orders"]).toEqual({ x: 999, y: 777 });
    // a mode change keeps a hand-made arrangement
    await user.click(within(screen.getByTestId("catalog-display-mode")).getByRole("button", { name: /Keys/ }));
    expect(node("t-orders").position).toEqual({ x: 999, y: 777 });
    await user.click(screen.getByTestId("catalog-auto-layout"));
    expect(node("t-orders").position).not.toEqual({ x: 999, y: 777 });
    expect(laidOut).toBeDefined();
  });

  it("hands measured sizes back to the nodes so the minimap can draw them", () => {
    setup();
    act(() => canvas.props.onNodesChange([{ id: "t-orders", type: "dimensions", dimensions: { width: 380, height: 170 } }]));
    expect(node("t-orders").measured).toEqual({ width: 380, height: 170 });
  });

  it("folds a table when its node asks", () => {
    setup();
    act(() => physicalNodeCallbacks.onToggleCollapse?.("t-orders"));
    expect(node("t-orders").data.collapsed).toBe(true);
    expect(node("t-orders").data.columns).toEqual([]);
    act(() => physicalNodeCallbacks.onToggleCollapse?.("t-orders"));
    expect(node("t-orders").data.collapsed).toBe(false);
  });

  it("reports clicks on a table, a key and the empty canvas", () => {
    const { props } = setup();
    canvas.props.onNodeClick({}, { id: "t-orders" });
    expect(props.onSelectTable).toHaveBeenCalledWith("t-orders");
    canvas.props.onEdgeClick({}, { id: "r-cust" });
    expect(props.onSelectRelationship).toHaveBeenCalledWith("r-cust");
    canvas.props.onPaneClick();
    expect(props.onSelectTable).toHaveBeenLastCalledWith(null);
    expect(props.onSelectRelationship).toHaveBeenLastCalledWith(null);
  });

  it("highlights what is related to the selected table", () => {
    setup({ selTable: "t-customers" });
    expect(node("t-customers").selected).toBe(true);
    expect(node("t-orders").data.related).toBe(true);
    expect(node("t-coupons").data.dimmed).toBe(true);
  });

  it("explains every mark in the legend", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByTestId("catalog-legend-button"));
    const legend = await screen.findByTestId("catalog-legend");
    expect(within(legend).getByText("Zero or many")).toBeInTheDocument();
    expect(within(legend).getByText("Whether a parent is required is not reported")).toBeInTheDocument();
    expect(within(legend).getByText(/foot is on the referencing/)).toBeInTheDocument();
  });

  it("exports the diagram as a PNG named after the schema", async () => {
    const user = userEvent.setup();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    setup();
    await user.click(screen.getByTestId("catalog-export"));
    expect(toPng).toHaveBeenCalledOnce();
    expect(click).toHaveBeenCalledOnce();
    const a = click.mock.contexts[0] as HTMLAnchorElement;
    expect(a.download).toBe("demo_svc.demo_db.app-erd.png");
    expect(a.href).toContain("data:image/png");
    expect(screen.getByTestId("catalog-export")).toBeEnabled();
    click.mockRestore();
  });

  it("asks the browser for full screen on the workspace", async () => {
    const user = userEvent.setup();
    const request = vi.fn(async () => {});
    HTMLElement.prototype.requestFullscreen = request;
    setup();
    await user.click(screen.getByTestId("catalog-fullscreen"));
    expect(request).toHaveBeenCalledOnce();
    expect(request.mock.contexts[0]).toContainElement(screen.getByTestId("catalog-diagram-toolbar"));
  });
});
