/**
 * DataModelWorkspace — the editor's command, conflict and undo/redo flow.
 *
 * React Flow cannot lay out under jsdom, so the fake below renders each node
 * and edge through the workspace's own `nodeTypes` / `edgeTypes` and records
 * the props it was given, so a test can fire a drag-stop or a connection the
 * way React Flow would. The API is mocked per path; every command answer
 * moves the content to the next revision, as the server does.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps, ComponentType, ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import type { Connection, Edge, Node } from "@xyflow/react";
import i18n from "@/i18n";
import { dmContent } from "@/test/fixtures/dataModel";
import type { DmContent, DmLinkSuggestion, DmModelDetail, DmOutline, DmView } from "@/types";

const rf = vi.hoisted(() => ({
  updateNodeInternals: vi.fn(),
  fitView: vi.fn(),
  zoomIn: vi.fn(),
  zoomOut: vi.fn(),
  zoomTo: vi.fn(),
  props: null as null | {
    nodes: Node[];
    edges: Edge[];
    onNodeDragStop?: (e: unknown, n: Node) => void;
    onConnect?: (c: Connection) => void;
    onNodeClick?: (e: unknown, n: Node) => void;
    onEdgeClick?: (e: unknown, ed: Edge) => void;
    onPaneClick?: () => void;
    nodesConnectable?: boolean;
    deleteKeyCode?: unknown;
    onConnectStart?: (e: unknown, p: { nodeId: string | null }) => void;
    onConnectEnd?: () => void;
    className?: string;
    connectionLineStyle?: Record<string, unknown>;
    connectionMode?: string;
  },
}));

vi.mock("@xyflow/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@xyflow/react")>();
  type Comp = ComponentType<Record<string, unknown>>;
  const ReactFlow = (props: ComponentProps<typeof actual.ReactFlow>) => {
    rf.props = props as unknown as NonNullable<typeof rf.props>;
    return (
      <div data-testid="rf">
        {(props.nodes ?? []).map((n) => {
          const NodeComp = props.nodeTypes?.[n.type ?? ""] as Comp | undefined;
          return <div key={n.id}>{NodeComp ? <NodeComp id={n.id} data={n.data} /> : null}</div>;
        })}
        <svg>
          {(props.edges ?? []).map((e) => {
            const EdgeComp = props.edgeTypes?.[e.type ?? ""] as Comp | undefined;
            return EdgeComp ? (
              <EdgeComp
                key={e.id}
                id={e.id}
                sourceX={0}
                sourceY={0}
                targetX={300}
                targetY={0}
                sourcePosition={actual.Position.Right}
                targetPosition={actual.Position.Left}
                data={e.data}
                selected={e.selected}
              />
            ) : null;
          })}
        </svg>
      </div>
    );
  };
  return {
    ...actual,
    ReactFlow,
    ReactFlowProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
    useReactFlow: () => ({
      screenToFlowPosition: (p: { x: number; y: number }) => p,
      getNode: () => undefined,
      fitView: rf.fitView,
      zoomIn: rf.zoomIn,
      zoomOut: rf.zoomOut,
      zoomTo: rf.zoomTo,
    }),
    useViewport: () => ({ x: 0, y: 0, zoom: 1 }),
    useUpdateNodeInternals: () => rf.updateNodeInternals,
    Background: () => null,
    Controls: () => null,
    MiniMap: () => null,
    Handle: ({ id, type, title, className }: { id: string; type: string; title?: string; className?: string }) => (
      <span data-handle={`${type}:${id}`} title={title} className={className} />
    ),
    BaseEdge: ({ path }: { path: string }) => <path d={path} />,
    EdgeLabelRenderer: ({ children }: { children: ReactNode }) => <foreignObject>{children}</foreignObject>,
  };
});

const auth = vi.hoisted(() => ({ permissions: { "*": true } as Record<string, boolean> }));
// The bar's card control asks for the card types; this workspace has none.
vi.mock("@/hooks/useMetamodel", () => ({
  useMetamodel: () => ({ types: [], relationTypes: [], loading: false, getType: () => undefined }),
}));
vi.mock("@/hooks/AuthContext", () => ({
  useAuthContext: () => ({ user: { id: "u1", permissions: auth.permissions } }),
}));

const picker = vi.hoisted(() => ({
  onChange: null as null | ((ids: string[], picked: { id: string; name: string; type: string }[]) => void),
}));
vi.mock("@/components/CardMultiPicker", () => ({
  default: (props: { onChange: NonNullable<typeof picker.onChange> }) => {
    picker.onChange = props.onChange;
    return <div data-testid="card-multi-picker" />;
  },
}));

vi.mock("@/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/client")>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn(), patch: vi.fn() } };
});

import { api, ApiError } from "@/api/client";
import DataModelWorkspace from "./DataModelWorkspace";

const MODEL = "m1";
let content: DmContent;
let view: DmView;
let status: DmModelDetail["status"];
let myAccess: DmModelDetail["my_access"];
/** Elements the model holds and the open view leaves out: only the outline knows them. */
let offView: string[];
let suggestions: DmLinkSuggestion[];
let modelOver: Partial<DmModelDetail>;

function detail(): DmModelDetail {
  return {
    id: MODEL,
    name: "Orders",
    kind: content.kind,
    status,
    description: null,
    revision: content.revision,
    updated_at: null,
    access: "open",
    my_access: myAccess,
    views: [view, { id: "v2", name: "Second", elements: {}, view_revision: 1 }],
    revisions: [],
    ...modelOver,
  };
}

function outline(): DmOutline {
  const row = (id: string, name: string) => ({
    id, name, namespace: null, group_id: null, observed: false, boundary: false, attribute_count: 2, has_card: false, has_link: false,
  });
  return { revision: content.revision, entities: [...content.entities.map((e) => row(e.id, e.name)), ...offView.map((name) => row(name.toLowerCase(), name))] };
}

const get = vi.mocked(api.get);
const post = vi.mocked(api.post);
const patch = vi.mocked(api.patch);

function commandResult(inverse: unknown[]) {
  content = { ...content, revision: content.revision + 1 };
  return { revision: content.revision, counts: { created: 0, updated: 0, deleted: 0 }, created_ids: [], inverse_ops: inverse, replayed: false };
}

function conflict() {
  return new ApiError("conflict", 409, { code: "DM_REVISION_CONFLICT", message: "Revision moved" });
}

beforeEach(() => {
  auth.permissions = { "*": true };
  content = dmContent();
  view = { id: "v1", name: "Main", elements: { cust: { x: 600, y: 0, collapsed: false }, ord: { x: 0, y: 0, collapsed: false } }, view_revision: 4 };
  status = "draft";
  myAccess = "edit";
  offView = [];
  suggestions = [];
  modelOver = {};
  rf.props = null;
  rf.updateNodeInternals.mockReset();
  rf.fitView.mockReset();
  rf.zoomIn.mockReset();
  rf.zoomOut.mockReset();
  rf.zoomTo.mockReset();
  localStorage.clear();
  localStorage.setItem("turboea.dataModels.panelOpen", "open");
  get.mockReset();
  post.mockReset();
  patch.mockReset();
  get.mockImplementation(async (path: string) => {
    if (path === `/data-models/${MODEL}`) return detail();
    if (path.startsWith(`/data-models/${MODEL}/content?view_id=`)) return content;
    if (path === `/data-models/${MODEL}/outline`) return outline();
    if (path === `/data-models/${MODEL}/link-suggestions`) return { suggestions, truncated: false };
    if (path === `/data-models/${MODEL}/trace`) return { rows: [], total: 0, truncated: false };
    throw new Error(`unexpected GET ${path}`);
  });
  patch.mockImplementation(async (_path: string, body: unknown) => {
    const { elements } = body as { elements: Record<string, DmView["elements"][string] | null> };
    const next = { ...view.elements };
    for (const [k, v] of Object.entries(elements)) {
      if (v) next[k] = v;
      else delete next[k];
    }
    view = { ...view, elements: next, view_revision: view.view_revision + 1 };
    return view;
  });
});

function renderWorkspace(search = "") {
  return render(
    <MemoryRouter initialEntries={[`/data-models/${MODEL}${search}`]}>
      <Routes>
        <Route path="/data-models/:id" element={<DataModelWorkspace />} />
      </Routes>
    </MemoryRouter>,
  );
}

const undoButton = () => screen.getByRole("button", { name: "Undo" });
const redoButton = () => screen.getByRole("button", { name: "Redo" });
const revisionChip = (n: number) => screen.findByText(`Working draft · edit ${n}`);
const commandBodies = () =>
  post.mock.calls.filter(([p]) => p === `/data-models/${MODEL}/commands`).map(([, b]) => b as Record<string, unknown>);

describe("DataModelWorkspace", () => {
  it("shows the model, its entities sorted, and the canvas projection", async () => {
    renderWorkspace();
    expect(await screen.findByRole("heading", { name: "Orders" })).toBeInTheDocument();
    expect(await revisionChip(3)).toBeInTheDocument();
    const rail = screen.getByRole("list", { name: "Entities" });
    expect([...rail.querySelectorAll(".MuiListItemText-primary")].map((el) => el.textContent)).toEqual([
      "Customer",
      "Order",
    ]);
    // Nodes render through the workspace's node type, rows and badges included.
    expect(screen.getByLabelText("Entity Customer, 2 attributes")).toBeInTheDocument();
    expect(screen.getAllByTitle("Primary key").length).toBeGreaterThan(0);
    expect(screen.getByTitle("Foreign key")).toBeInTheDocument();
    // The edge renders its accessible description and label.
    expect(screen.getByRole("img", { name: "Each Order refers to exactly one Customer" })).toBeInTheDocument();
    expect(rf.props!.edges[0]).toMatchObject({ sourceHandle: "o-cust:r", targetHandle: "c-id:l" });
  });

  it("uses table and column vocabulary throughout a physical workspace", async () => {
    content.kind = "physical";
    content.attributes = content.attributes.map((a) => a.id === "c-id" ? { ...a, native_type: "bigint" } : a);
    renderWorkspace();
    await revisionChip(3);
    const tables = screen.getByRole("list", { name: "Tables" });
    expect(screen.getByRole("button", { name: "Add table" })).toBeEnabled();
    expect(screen.getByRole("textbox", { name: "Find table" })).toBeInTheDocument();
    await userEvent.click(within(tables).getByText("Customer"));
    expect(screen.getByRole("textbox", { name: "Table name" })).toHaveValue("Customer");
    expect(screen.getByRole("textbox", { name: "Find column" })).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Columns of Customer" })).toHaveTextContent("bigint");
    await userEvent.click(screen.getByRole("button", { name: "Expand column editor" }));
    expect(screen.getByTestId("dm-side-panel")).toHaveStyle({ width: "760px" });
    expect(screen.queryByRole("button", { name: "Add entity" })).not.toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it("sends a command at the current revision and undoes and redoes it with the server's inverses", async () => {
    post.mockImplementation(async (_p: string, body: unknown) => {
      const op = (body as { ops: { op: string }[] }).ops[0].op;
      return commandResult([{ op: `inverse-of-${op}` }]);
    });
    vi.spyOn(crypto, "randomUUID").mockReturnValue("new-entity" as `${string}-${string}-${string}-${string}-${string}`);
    renderWorkspace();
    await revisionChip(3);
    expect(undoButton()).toBeDisabled();

    await userEvent.click(screen.getByRole("button", { name: /Add entity$/ }));
    await revisionChip(4);
    expect(commandBodies()[0]).toEqual({
      expected_revision: 3,
      idempotency_key: "new-entity",
      ops: [{ op: "entity.create", id: "new-entity", name: "Entity 3" }],
    });
    // Placing it is a layout patch at the view's revision, never a command.
    expect(patch).toHaveBeenCalledWith(`/data-models/${MODEL}/views/v1`, {
      expected_view_revision: 4,
      // Centred on the canvas, below Order (2 rows: 90 px tall) plus a gap.
      elements: { "new-entity": { x: -130, y: 138, collapsed: false } },
    });
    await waitFor(() => expect(undoButton()).toBeEnabled());
    expect(redoButton()).toBeDisabled();

    await userEvent.click(undoButton());
    await revisionChip(5);
    expect(commandBodies()[1]).toMatchObject({ expected_revision: 4, ops: [{ op: "inverse-of-entity.create" }] });
    await waitFor(() => expect(redoButton()).toBeEnabled());
    expect(undoButton()).toBeDisabled();

    await userEvent.click(redoButton());
    await revisionChip(6);
    expect(commandBodies()[2]).toMatchObject({ expected_revision: 5, ops: [{ op: "inverse-of-inverse-of-entity.create" }] });
    await waitFor(() => expect(undoButton()).toBeEnabled());
    expect(redoButton()).toBeDisabled();
    vi.mocked(crypto.randomUUID).mockRestore();
  });

  it("a fresh command clears the redo stack", async () => {
    post.mockImplementation(async () => commandResult([{ op: "inv" }]));
    renderWorkspace();
    await revisionChip(3);
    await userEvent.click(screen.getAllByRole("button", { name: "Delete relationship" })[0]);
    await revisionChip(4);
    await userEvent.click(undoButton());
    await waitFor(() => expect(redoButton()).toBeEnabled());
    await userEvent.click(screen.getAllByRole("button", { name: "Delete relationship" })[0]);
    await revisionChip(6);
    await waitFor(() => expect(redoButton()).toBeDisabled());
  });

  it("a revision conflict reloads, warns and clears the undo history", async () => {
    post.mockImplementationOnce(async () => commandResult([{ op: "inv" }]));
    renderWorkspace();
    await revisionChip(3);
    await userEvent.click(screen.getAllByRole("button", { name: "Delete relationship" })[0]);
    await revisionChip(4);
    await waitFor(() => expect(undoButton()).toBeEnabled());

    content = { ...content, revision: 9 }; // someone else edited
    post.mockRejectedValueOnce(conflict());
    const loadsBefore = get.mock.calls.length;
    await userEvent.click(undoButton());
    expect(await screen.findByText(/Someone else changed this model/)).toBeInTheDocument();
    expect(await revisionChip(9)).toBeInTheDocument();
    expect(get.mock.calls.length).toBeGreaterThan(loadsBefore);
    expect(undoButton()).toBeDisabled();
    expect(redoButton()).toBeDisabled();
  });

  it("a refused command shows the first blocking finding and keeps the history", async () => {
    post.mockRejectedValueOnce(
      new ApiError("bad", 422, {
        code: "DM_VALIDATION",
        message: "Command refused",
        revision: content.revision,
      findings: [
          { code: "W", severity: "warning", phase: "advisory", message: "just a warning", object_ids: [], path: null },
          { code: "DM_NAME_DUPLICATE", severity: "error", phase: "structural", message: "Entity name 'Order' is used twice", object_ids: [], path: null },
        ],
      }),
    );
    renderWorkspace();
    await revisionChip(3);
    await userEvent.click(screen.getAllByRole("button", { name: "Delete relationship" })[0]);
    expect(await screen.findByText("Command refused — Entity name 'Order' is used twice")).toBeInTheDocument();
    expect(screen.getByText("Working draft · edit 3")).toBeInTheDocument();
  });

  it("shows a plain error message from a failed command", async () => {
    post.mockRejectedValueOnce(new Error("network down"));
    renderWorkspace();
    await revisionChip(3);
    await userEvent.click(screen.getAllByRole("button", { name: "Delete relationship" })[0]);
    const alert = await screen.findByText("network down");
    await userEvent.click(within(alert.closest(".MuiAlert-root") as HTMLElement).getByRole("button", { name: "Close" }));
    expect(screen.queryByText("network down")).not.toBeInTheDocument();
  });

  it("selecting an entity opens its editor and scopes the relationship list", async () => {
    post.mockImplementation(async () => commandResult([]));
    const c = dmContent();
    c.entities.push({ id: "prod", name: "Product", definition: null });
    c.relationships.push({ ...c.relationships[0], id: "rel2", name: "stocks", parent_entity_id: "prod", child_entity_id: "prod", fk: [] });
    content = c;
    renderWorkspace();
    await revisionChip(3);
    expect(screen.getByText("Select an entity to edit its attributes and keys.")).toBeInTheDocument();
    const list = screen.getByRole("list", { name: "Relationships" });
    expect(within(list).getByText("places")).toBeInTheDocument();
    expect(within(list).getByText("stocks")).toBeInTheDocument();

    await userEvent.click(within(screen.getByRole("list", { name: "Entities" })).getByText("Customer"));
    await userEvent.click(screen.getByRole("tab", { name: "Relationships" }));
    const own = screen.getByRole("list", { name: "Relationships" });
    expect(within(own).getByText("places")).toBeInTheDocument();
    expect(within(own).queryByText("stocks")).not.toBeInTheDocument();

    // The editor's edits go through the same command path.
    await userEvent.click(screen.getByRole("tab", { name: "Attributes (2)" }));
    await userEvent.click(screen.getByRole("button", { name: /Add attribute$/ }));
    await waitFor(() => expect(commandBodies()[0]).toMatchObject({ expected_revision: 3, ops: [{ op: "attribute.create", entity_id: "cust" }] }));
  });

  it("clicking a node, an edge and the pane drives the selection", async () => {
    renderWorkspace();
    await revisionChip(3);
    act(() => rf.props!.onNodeClick!({}, rf.props!.nodes.find((n) => n.id === "ord")!));
    expect(screen.getByRole("textbox", { name: "Entity name" })).toHaveValue("Order");
    act(() => rf.props!.onEdgeClick!({}, rf.props!.edges[0]));
    await waitFor(() => expect(rf.props!.edges[0].selected).toBe(true));
    act(() => rf.props!.onPaneClick!());
    await waitFor(() => expect(rf.props!.edges[0].selected).toBe(false));
  });

  it("dragging a node saves its rounded position to the view, not as a command", async () => {
    renderWorkspace();
    await revisionChip(3);
    const node = rf.props!.nodes.find((n) => n.id === "ord")!;
    await act(async () => rf.props!.onNodeDragStop!({}, { ...node, position: { x: 10.6, y: 20.2 } }));
    expect(patch).toHaveBeenCalledWith(`/data-models/${MODEL}/views/v1`, {
      expected_view_revision: 4,
      elements: { ord: { x: 11, y: 20, collapsed: false } },
    });
    expect(post).not.toHaveBeenCalled();
  });

  it("a view conflict warns and reloads the view", async () => {
    patch.mockRejectedValueOnce(new ApiError("conflict", 409, { code: "DM_VIEW_CONFLICT" }));
    renderWorkspace();
    await revisionChip(3);
    await userEvent.click(screen.getAllByRole("button", { name: "Remove from this view" })[0]);
    expect(await screen.findByText("This view was changed elsewhere. It has been reloaded.")).toBeInTheDocument();
  });

  it("removes an entity from the view and shows it again", async () => {
    renderWorkspace();
    await revisionChip(3);
    await userEvent.click(screen.getAllByRole("button", { name: "Remove from this view" })[0]);
    expect(patch).toHaveBeenLastCalledWith(`/data-models/${MODEL}/views/v1`, { expected_view_revision: 4, elements: { cust: null } });
    await userEvent.click(await screen.findByRole("button", { name: "Show in this view" }));
    expect(patch).toHaveBeenLastCalledWith(`/data-models/${MODEL}/views/v1`, {
      expected_view_revision: 5,
      elements: { cust: expect.objectContaining({ collapsed: false }) },
    });
  });

  it("collapsing an entity is a view change", async () => {
    renderWorkspace();
    await revisionChip(3);
    await userEvent.click(within(screen.getByLabelText("Entity Customer, 2 attributes")).getByRole("button", { name: "Hide attributes" }));
    expect(patch).toHaveBeenCalledWith(`/data-models/${MODEL}/views/v1`, {
      expected_view_revision: 4,
      elements: { cust: { x: 600, y: 0, collapsed: true } },
    });
    expect(await screen.findByText("2 rows hidden")).toBeInTheDocument();
  });

  it("connects from any dot to any dot, never a box to itself", async () => {
    renderWorkspace();
    await revisionChip(3);
    // Strict mode only let a right-hand dot reach a left-hand one: on live the
    // drag never started, so relationships could not be drawn at all.
    expect(rf.props!.connectionMode).toBe("loose");
    act(() => rf.props!.onConnect!({ source: "ord", target: "ord", sourceHandle: "o-id:l", targetHandle: "o-cust:r" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => rf.props!.onConnect!({ source: "ord", target: "cust", sourceHandle: "o-cust:l", targetHandle: "c-id:r" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("a drawn connection opens the relationship sheet pre-filled, and Apply sends one command", async () => {
    post.mockImplementation(async () => commandResult([]));
    renderWorkspace();
    await revisionChip(3);
    act(() => rf.props!.onConnect!({ source: "ord", target: "cust", sourceHandle: "o-cust:r", targetHandle: "c-id:l" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("combobox", { name: /Column mapped to id/ })).toHaveTextContent("customer_id");
    await userEvent.type(within(dialog).getByRole("textbox", { name: "Relationship name" }), "again");
    await userEvent.click(within(dialog).getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(commandBodies()[0].ops).toEqual([
      expect.objectContaining({ op: "relationship.create", name: "again", fk: [{ child_attribute_id: "o-cust", parent_attribute_id: "c-id" }] }),
    ]);
  });

  it("re-measures a box whose rows changed, so a new relationship's line shows without a reload", async () => {
    // Regression: the line of a new relationship ends on a dot of a row the
    // same command created. React Flow drops a line whose dot it has not
    // measured yet, so the workspace must ask it to re-measure that box.
    post.mockImplementation(async () => {
      const res = commandResult([]);
      content = {
        ...content,
        attributes: [
          ...content.attributes,
          { id: "o-cust2", entity_id: "ord", name: "customer_id_2", logical_type: "identifier", nullable: false, ordinal: 3, definition: null },
        ],
        relationships: [
          ...content.relationships,
          { ...content.relationships[0], id: "rel2", name: "again", fk: [{ child_attribute_id: "o-cust2", parent_attribute_id: "c-id" }] },
        ],
      };
      return res;
    });
    renderWorkspace();
    await revisionChip(3);
    rf.updateNodeInternals.mockClear();
    act(() => rf.props!.onConnect!({ source: "ord", target: "cust", sourceHandle: "o-cust:r", targetHandle: "c-id:l" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(within(dialog).getByRole("textbox", { name: "Relationship name" }), "again");
    await userEvent.click(within(dialog).getByRole("button", { name: "Apply" }));
    await revisionChip(4);
    await waitFor(() => expect(rf.props!.edges.map((e) => e.id)).toContain("rel2"));
    await waitFor(() => expect(rf.updateNodeInternals).toHaveBeenCalledWith(["ord"]));
    // Boxes whose rows did not change are left alone.
    expect(rf.updateNodeInternals.mock.calls.flat(2)).not.toContain("cust");
  });

  it("a model reload that answers after the box was placed does not take the box off the view", async () => {
    // Regression: Add entity / Import reloads the model and then saves the new
    // boxes' places. When the reload answered last, its older copy of the view
    // replaced the saved one, the new box became an unplaced stub off-screen,
    // and the canvas looked empty until the page was opened again.
    let beforePlacing: DmModelDetail | null = null;
    post.mockImplementation(async () => {
      content = { ...content, entities: [...content.entities, { id: "new", name: "Entity 3", definition: null }] };
      const res = commandResult([]);
      beforePlacing = detail(); // what the server would read while the save is still in flight
      return res;
    });
    vi.spyOn(crypto, "randomUUID").mockReturnValue("new" as `${string}-${string}-${string}-${string}-${string}`);
    renderWorkspace();
    await revisionChip(3);
    let releaseSlowReload: () => void = () => {};
    const slowReload = new Promise<void>((r) => (releaseSlowReload = r));
    get.mockImplementation(async (path: string) => {
      if (path === `/data-models/${MODEL}`) {
        await slowReload;
        return beforePlacing ?? detail();
      }
      if (path.startsWith(`/data-models/${MODEL}/content?view_id=`)) return content;
      throw new Error(`unexpected GET ${path}`);
    });
    await userEvent.click(screen.getByRole("button", { name: /Add entity$/ }));
    await waitFor(() => expect(patch).toHaveBeenCalled());
    await waitFor(() => expect(rf.props!.nodes.find((n) => n.id === "new")?.data).toMatchObject({ stub: false }));
    await act(async () => releaseSlowReload());
    await revisionChip(4);
    await new Promise((r) => setTimeout(r, 20));
    expect(rf.props!.nodes.find((n) => n.id === "new")?.data).toMatchObject({ stub: false });
    vi.mocked(crypto.randomUUID).mockRestore();
  });

  it("an imported entity shows without a reload, though the content read before it was placed", async () => {
    // Regression, seen live: the server returns only the entities placed on the
    // view. The reload after the import's command was read before the import
    // placed its boxes, so it came back without them, and nothing reloaded the
    // content after the placing: the canvas stayed empty until a page refresh.
    const viewSlice = (v: DmView): DmContent => ({
      ...content,
      entities: content.entities.filter((e) => e.id in v.elements),
    });
    let staleView: DmView | null = null;
    post.mockImplementation(async (path: string) => {
      if (path.endsWith("/inventory-proposal")) {
        return [{ card: { id: "k-Product", type: "DataObject", name: "Product", description: null }, attributes: [] }];
      }
      const ops = (post.mock.calls.at(-1)![1] as { ops: { op: string; id?: string; name?: string }[] }).ops;
      const created = ops.filter((o) => o.op === "entity.create").map((o) => ({ id: o.id!, name: o.name!, definition: null }));
      content = { ...content, entities: [...content.entities, ...created] };
      staleView = view; // the view as the server reads it before the boxes are saved
      return commandResult([]);
    });
    get.mockImplementation(async (path: string) => {
      if (path === `/data-models/${MODEL}`) return detail();
      if (path.startsWith(`/data-models/${MODEL}/content?view_id=`)) {
        const v = staleView ?? view;
        staleView = null; // only the reload right after the command reads stale
        return viewSlice(v);
      }
      throw new Error(`unexpected GET ${path}`);
    });
    // As in the live log, the save answers after the reload has gone out.
    const savePlacement = patch.getMockImplementation()!;
    patch.mockImplementation(async (...args: Parameters<typeof savePlacement>) => {
      await new Promise((r) => setTimeout(r, 30));
      return savePlacement(...args);
    });
    renderWorkspace();
    await revisionChip(3);
    await userEvent.click(screen.getByRole("button", { name: /Import from inventory$/ }));
    act(() => picker.onChange!(["k-Product"], [{ id: "k-Product", name: "Product", type: "DataObject" }]));
    const dialog = await screen.findByRole("dialog", { name: "Import from inventory" });
    await userEvent.click(await within(dialog).findByRole("button", { name: "Import 1 entity" }));
    await revisionChip(4);
    await waitFor(() => expect(screen.getByLabelText(/^Entity Product,/)).toBeInTheDocument());
    const rail = screen.getByRole("list", { name: "Entities" });
    expect(within(rail).getByText("Product")).toBeInTheDocument();
  });

  it("imports picked inventory cards in one command and places them beside the boxes there", async () => {
    let n = 0;
    vi.spyOn(crypto, "randomUUID").mockImplementation(() => `id-${++n}` as `${string}-${string}-${string}-${string}-${string}`);
    post.mockImplementation(async (path: string) => {
      if (path.endsWith("/inventory-proposal")) {
        return ["Product", "Supplier"].map((name) => ({
          card: { id: `k-${name}`, type: "DataObject", name, description: null },
          attributes: [],
        }));
      }
      return commandResult([{ op: "inv" }]);
    });
    renderWorkspace();
    await revisionChip(3);
    await userEvent.click(screen.getByRole("button", { name: /Import from inventory$/ }));
    act(() =>
      picker.onChange!(
        ["k-Product", "k-Supplier"],
        ["k-Product", "k-Supplier"].map((id) => ({ id, name: id, type: "DataObject" })),
      ),
    );
    const dialog = await screen.findByRole("dialog", { name: "Import from inventory" });
    await userEvent.click(await within(dialog).findByRole("button", { name: "Import 2 entities" }));
    await revisionChip(4);
    expect(commandBodies()).toHaveLength(1);
    expect(commandBodies()[0].ops).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ op: "trace.create", card_id: "k-Product", mapping_kind: "realizes_concept" }),
        expect.objectContaining({ op: "trace.create", card_id: "k-Supplier" }),
      ]),
    );
    const entities = (commandBodies()[0].ops as { op: string; id: string }[]).filter((o) => o.op === "entity.create");
    // Right of the rightmost box (Customer at x 600, 260 wide), top-aligned, one gap apart.
    await waitFor(() =>
      expect(patch).toHaveBeenCalledWith(`/data-models/${MODEL}/views/v1`, {
        expected_view_revision: 4,
        elements: {
          [entities[0].id]: { x: 956, y: 0, collapsed: false },
          [entities[1].id]: { x: 1264, y: 0, collapsed: false },
        },
      }),
    );
    await waitFor(() => expect(rf.fitView).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    // One undo takes the whole import back.
    await waitFor(() => expect(undoButton()).toBeEnabled());
    vi.mocked(crypto.randomUUID).mockRestore();
  });

  it("Auto-arrange lays every placed box out with no overlap, as one view change", async () => {
    // Pile both boxes on the same spot, the way an old import could leave them.
    view = { ...view, elements: { cust: { x: 0, y: 0, collapsed: false }, ord: { x: 10, y: 10, collapsed: true } } };
    renderWorkspace();
    await revisionChip(3);
    await userEvent.click(screen.getByRole("button", { name: "Auto-arrange" }));
    await waitFor(() => expect(patch).toHaveBeenCalledTimes(1));
    const { elements } = patch.mock.calls[0][1] as { elements: Record<string, { x: number; y: number; collapsed: boolean }> };
    // Customer is Order's parent, so it goes left; Order keeps its collapsed state.
    expect(elements.cust.x).toBeLessThan(elements.ord.x);
    expect(elements.ord.collapsed).toBe(true);
    expect(elements.cust.x + 260).toBeLessThanOrEqual(elements.ord.x);
    expect(commandBodies()).toHaveLength(0);
    await waitFor(() => expect(rf.fitView).toHaveBeenCalled());
  });

  it("Auto-arrange needs two boxes on the view and the edit permission", async () => {
    view = { ...view, elements: { cust: { x: 0, y: 0, collapsed: false } } };
    renderWorkspace();
    await revisionChip(3);
    expect(screen.getByRole("button", { name: "Auto-arrange" })).toBeDisabled();
  });

  it("a new entity lands below a tall box in its way, not on top of it", async () => {
    let n = 0;
    vi.spyOn(crypto, "randomUUID").mockImplementation(() => `id-${++n}` as `${string}-${string}-${string}-${string}-${string}`);
    // A tall box exactly where a new one would go (the view centre is 0,0 here).
    content = {
      ...content,
      attributes: [
        ...content.attributes,
        ...Array.from({ length: 20 }, (_, i) => ({
          id: `o-x${i}`, entity_id: "ord", name: `col_${i}`, logical_type: "text", nullable: true, ordinal: 10 + i, definition: null,
        })),
      ],
    };
    view = { ...view, elements: { ...view.elements, ord: { x: -130, y: 0, collapsed: false } } };
    post.mockImplementation(async () => commandResult([]));
    renderWorkspace();
    await revisionChip(3);
    await userEvent.click(screen.getByRole("button", { name: /Add entity$/ }));
    await waitFor(() => expect(patch).toHaveBeenCalled());
    const { elements } = patch.mock.calls[0][1] as { elements: Record<string, { x: number; y: number }> };
    const spot = Object.values(elements)[0];
    // Order: 22 rows of 25 px under a 40 px header; the new box starts below it plus a gap.
    expect(spot.y).toBeGreaterThanOrEqual(40 + 22 * 25 + 48);
    vi.mocked(crypto.randomUUID).mockRestore();
  });

  it("a refused import keeps the dialog open and places nothing", async () => {
    post.mockImplementation(async (path: string) => {
      if (path.endsWith("/inventory-proposal")) {
        return [{ card: { id: "k-x", type: "DataObject", name: "X", description: null }, attributes: [] }];
      }
      throw new Error("refused");
    });
    renderWorkspace();
    await revisionChip(3);
    await userEvent.click(screen.getByRole("button", { name: /Import from inventory$/ }));
    act(() => picker.onChange!(["k-x"], [{ id: "k-x", name: "X", type: "DataObject" }]));
    const dialog = await screen.findByRole("dialog", { name: "Import from inventory" });
    await userEvent.click(await within(dialog).findByRole("button", { name: "Import 1 entity" }));
    expect(await screen.findByText("refused")).toBeInTheDocument();
    expect(patch).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Import from inventory" })).toBeInTheDocument();
  });

  it("hides and shows the side panel, and remembers it", async () => {
    localStorage.removeItem("turboea.dataModels.panelOpen");
    const { unmount } = renderWorkspace();
    await revisionChip(3);
    const panel = screen.getByTestId("dm-side-panel");
    expect(panel).not.toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Show the side panel" }));
    expect(panel).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Hide the side panel" }));
    expect(panel).not.toBeVisible();
    expect(screen.queryByRole("separator", { name: "Resize the side panel" })).toBeNull();
    unmount();
    // Opened again later, the panel is still hidden.
    renderWorkspace();
    await revisionChip(3);
    expect(screen.getByTestId("dm-side-panel")).not.toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Show the side panel" }));
    expect(screen.getByTestId("dm-side-panel")).toBeVisible();
  });

  it("resizing the side panel changes its width and remembers it", async () => {
    localStorage.removeItem("turboea.dataModels.panelOpen");
    renderWorkspace();
    await revisionChip(3);
    await userEvent.click(screen.getByRole("button", { name: "Show the side panel" }));
    const handle = screen.getByRole("separator", { name: "Resize the side panel" });
    act(() => {
      handle.focus();
    });
    await userEvent.keyboard("{End}");
    expect(screen.getByTestId("dm-side-panel")).toHaveStyle({ width: "760px" });
    expect(localStorage.getItem("turboea.dataModels.panelWidth")).toBe("760");
  });

  it("offers labelled modelling actions and one canvas zoom control set", async () => {
    renderWorkspace();
    await revisionChip(3);
    expect(screen.getByRole("link", { name: "Back to data models" })).toHaveAttribute("href", "/data-models");
    const toolbar = screen.getByRole("toolbar", { name: "Create" });
    expect(within(toolbar).getByRole("button", { name: "Add entity" })).toBeEnabled();
    expect(within(toolbar).getByRole("button", { name: "Import from inventory" })).toBeEnabled();
    // Nothing hides behind a More menu, and zoom is on the canvas, once.
    expect(screen.queryByRole("button", { name: "More actions" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(rf.zoomIn).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Proof of concept")).toBeNull();
  });

  it("an entity dragged from the palette is created where it is dropped", async () => {
    // jsdom has no DragEvent, so fireEvent.drop would drop clientX / clientY.
    if (!("DragEvent" in window)) {
      Object.defineProperty(window, "DragEvent", { value: class extends MouseEvent {}, configurable: true });
    }
    vi.spyOn(crypto, "randomUUID").mockReturnValue("dropped" as `${string}-${string}-${string}-${string}-${string}`);
    post.mockImplementation(async () => commandResult([]));
    renderWorkspace();
    await revisionChip(3);
    const palette = screen.getByRole("toolbar", { name: "Create" });
    const canvas = screen.getByTestId("dm-canvas");
    const data = new Map<string, string>();
    const dataTransfer = {
      setData: (k: string, v: string) => data.set(k, v),
      get types() {
        return [...data.keys()];
      },
      effectAllowed: "",
      dropEffect: "",
    };
    fireEvent.dragStart(within(palette).getByRole("button", { name: "Add entity" }), { dataTransfer });
    // Something else dragged in (a file, say) is not taken.
    expect(fireEvent.dragOver(canvas, { dataTransfer: { types: ["Files"] } })).toBe(true);
    expect(fireEvent.dragOver(canvas, { dataTransfer })).toBe(false); // accepted: default prevented
    fireEvent.drop(canvas, { dataTransfer, clientX: 1500, clientY: 900 });
    await waitFor(() => expect(patch).toHaveBeenCalled());
    expect(commandBodies()[0].ops).toEqual([expect.objectContaining({ op: "entity.create", id: "dropped" })]);
    // Centred on the drop point (boxes are 260 wide), clear of the other boxes.
    expect(patch.mock.calls[0][1]).toMatchObject({ elements: { dropped: { x: 1370, y: 900, collapsed: false } } });
    vi.mocked(crypto.randomUUID).mockRestore();
  });

  it("nothing can be dropped on a read-only model", async () => {
    auth.permissions = { "data_models.view": true };
    renderWorkspace();
    await revisionChip(3);
    const canvas = screen.getByTestId("dm-canvas");
    const dataTransfer = { types: ["application/x-turboea-dm-entity"], dropEffect: "" };
    expect(fireEvent.dragOver(canvas, { dataTransfer })).toBe(true);
    fireEvent.drop(canvas, { dataTransfer, clientX: 10, clientY: 10 });
    expect(post).not.toHaveBeenCalled();
  });

  it("keyboard shortcuts: Ctrl+Z / Ctrl+Y undo and redo, Delete removes the selected relationship, F fits", async () => {
    post.mockImplementation(async (_p: string, body: unknown) => {
      const op = (body as { ops: { op: string }[] }).ops[0].op;
      return commandResult([{ op: `inverse-of-${op}` }]);
    });
    renderWorkspace();
    await revisionChip(3);
    // React Flow's own Delete key is off: it would only drop the line from the screen.
    expect(rf.props!.deleteKeyCode).toBeNull();
    await userEvent.keyboard("f");
    expect(rf.fitView).toHaveBeenCalledTimes(1);
    // Nothing selected, nothing to undo: these keys do nothing.
    await userEvent.keyboard("{Delete}{Control>}z{/Control}");
    expect(post).not.toHaveBeenCalled();
    act(() => rf.props!.onEdgeClick!({}, rf.props!.edges[0]));
    await userEvent.keyboard("{Delete}");
    await revisionChip(4);
    expect(commandBodies()[0].ops).toEqual([{ op: "relationship.delete", id: "rel" }]);
    await userEvent.keyboard("{Control>}z{/Control}");
    await revisionChip(5);
    expect(commandBodies()[1].ops).toEqual([{ op: "inverse-of-relationship.delete" }]);
    await userEvent.keyboard("{Control>}y{/Control}");
    await revisionChip(6);
    expect(commandBodies()[2].ops).toEqual([{ op: "inverse-of-inverse-of-relationship.delete" }]);
  });

  it("shortcuts leave typing alone", async () => {
    renderWorkspace();
    await revisionChip(3);
    act(() => rf.props!.onEdgeClick!({}, rf.props!.edges[0]));
    await userEvent.type(screen.getByRole("textbox", { name: "Find entity" }), "f{Backspace}{Delete}");
    expect(rf.fitView).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
  });

  it("every dot says what dragging it does", async () => {
    const { container } = renderWorkspace();
    await revisionChip(3);
    const dots = [...container.querySelectorAll("[data-handle]")];
    expect(dots.length).toBeGreaterThan(0);
    for (const d of dots) {
      expect(d).toHaveAttribute("title", "Drag to another entity to create a relationship");
      expect(d).toHaveClass("dm-anchor");
    }
  });

  it("while a connection is drawn the canvas is marked, so other boxes show as drop targets", async () => {
    renderWorkspace();
    await revisionChip(3);
    expect(rf.props!.className).toBeUndefined();
    expect(rf.props!.connectionLineStyle).toMatchObject({ strokeWidth: 2, strokeDasharray: "6 4" });
    act(() => rf.props!.onConnectStart!({}, { nodeId: "ord" }));
    expect(rf.props!.className).toBe("dm-connecting");
    act(() => rf.props!.onConnectEnd!());
    expect(rf.props!.className).toBeUndefined();
  });

  it("shows the connect hint once: two boxes and no relationship, until it is closed", async () => {
    content = { ...content, relationships: [] };
    const { unmount } = renderWorkspace();
    await revisionChip(3);
    const hint = screen.getByTestId("dm-connect-hint");
    expect(hint).toHaveTextContent("drag from one of its dots to the other box");
    await userEvent.click(within(hint).getByRole("button", { name: "Close" }));
    expect(screen.queryByTestId("dm-connect-hint")).toBeNull();
    unmount();
    renderWorkspace();
    await revisionChip(3);
    expect(screen.queryByTestId("dm-connect-hint")).toBeNull();
  });

  it("shows no connect hint with a relationship, with one box, or to a reader", async () => {
    const { unmount } = renderWorkspace(); // the fixture has a relationship
    await revisionChip(3);
    expect(screen.queryByTestId("dm-connect-hint")).toBeNull();
    unmount();
    content = { ...content, relationships: [] };
    view = { ...view, elements: { cust: { x: 0, y: 0, collapsed: false } } };
    const second = renderWorkspace();
    await revisionChip(3);
    expect(screen.queryByTestId("dm-connect-hint")).toBeNull();
    second.unmount();
    view = { ...view, elements: { cust: { x: 0, y: 0, collapsed: false }, ord: { x: 600, y: 0, collapsed: false } } };
    auth.permissions = { "data_models.view": true };
    renderWorkspace();
    await revisionChip(3);
    expect(screen.queryByTestId("dm-connect-hint")).toBeNull();
  });

  it("validate lists the findings, or says there are none", async () => {
    post.mockResolvedValueOnce({ revision: content.revision, findings: [] });
    renderWorkspace();
    await revisionChip(3);
    await userEvent.click(screen.getByRole("button", { name: "Validate" }));
    expect(await screen.findByText("No findings.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    post.mockResolvedValueOnce({
      revision: content.revision,
      findings: [{ code: "DM_NO_PK", severity: "error", phase: "publish", message: "Order has no primary key", object_ids: [], path: null }],
    });
    await userEvent.click(screen.getByRole("button", { name: "Validate" }));
    expect(await screen.findByText("Order has no primary key")).toBeInTheDocument();
    // The code is for the log, not for the reader.
    expect(screen.queryByText(/DM_NO_PK/)).toBeNull();
  });

  it("a failed validate shows the error", async () => {
    post.mockRejectedValueOnce(new Error("boom"));
    renderWorkspace();
    await revisionChip(3);
    await userEvent.click(screen.getByRole("button", { name: "Validate" }));
    expect(await screen.findByText("boom")).toBeInTheDocument();
  });

  it("blocks publication for validation errors and permits warnings after revalidation", async () => {
    renderWorkspace();
    await revisionChip(3);
    post.mockResolvedValueOnce({ revision: 3, findings: [{ code: "DM_NO_PK", severity: "error", phase: "publish", message: "Missing primary key", object_ids: ["ord"], path: null }] });
    await userEvent.click(screen.getByRole("button", { name: /Publish$/ }));
    expect(await screen.findByText("Missing primary key")).toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: "Order" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publish revision 1" })).toBeDisabled();
    expect(post.mock.calls.some(([path]) => path.endsWith("/publish"))).toBe(false);
    post.mockResolvedValueOnce({ revision: 3, findings: [{ code: "ADVISORY", severity: "warning", phase: "advisory", message: "Review description", object_ids: [], path: null }] });
    await userEvent.click(screen.getByRole("button", { name: "Validate" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Publish revision 1" })).toBeEnabled());
    expect(screen.getByText("Review description")).toBeInTheDocument();
  });

  it("counts a missing native type as a warning, translated, and keeps Publish enabled (F06)", async () => {
    renderWorkspace();
    await revisionChip(3);
    post.mockResolvedValueOnce({
      revision: 3,
      findings: [{ code: "DM_NATIVE_TYPE_MISSING", severity: "warning", phase: "advisory", message: "server text", object_ids: ["a", "b"], path: null }],
    });
    await userEvent.click(screen.getByRole("button", { name: /Publish$/ }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Publish revision 1" })).toBeEnabled());
    expect(screen.getByText("Warnings: 1")).toBeInTheDocument();
    expect(screen.getByText("Columns without a native database type: 2")).toBeInTheDocument();
    expect(screen.queryByText("server text")).not.toBeInTheDocument();
  });

  it("requires a fresh validation result and exposes errors with a retry", async () => {
    renderWorkspace();
    await revisionChip(3);
    post.mockResolvedValueOnce({ revision: 2, findings: [] });
    await userEvent.click(screen.getByRole("button", { name: /Publish$/ }));
    expect(await screen.findByRole("button", { name: "Publish revision 1" })).toBeDisabled();
    post.mockRejectedValueOnce(new Error("Validation unavailable"));
    await userEvent.click(screen.getByRole("button", { name: "Validate" }));
    expect(await within(screen.getByRole("dialog")).findByText("Validation unavailable")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publish revision 1" })).toBeDisabled();
  });

  it("separates the working draft from published history and links immutable snapshots", async () => {
    const base = get.getMockImplementation()!;
    get.mockImplementation(async (path, options) => {
      if (path === `/data-models/${MODEL}`) return { ...detail(), revisions: [{ number: 2, published_at: "2026-12-17T12:00:00Z", semantic_hash: "h" }] };
      if (path.endsWith("/revisions/2")) return { number: 2, source_revision: 2, semantic: content, views: [view] };
      return base(path, options);
    });
    renderWorkspace();
    await revisionChip(3);
    expect(await screen.findByText("Edited since latest publication", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("Latest published · revision 2")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Revision history" }));
    expect(screen.getByRole("link", { name: /Published revision 2/ })).toHaveAttribute("href", `/data-models/${MODEL}/revisions/2`);
  });

  it("publishes, and shows the blocking findings when publishing is refused", async () => {
    post.mockResolvedValueOnce({ revision: 3, findings: [] }).mockResolvedValueOnce({ number: 2 });
    renderWorkspace();
    await revisionChip(3);
    await userEvent.click(screen.getByRole("button", { name: /Publish$/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Publish revision 1" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await screen.findByText("Published as revision 2.")).toBeInTheDocument();

    post.mockResolvedValueOnce({ revision: content.revision, findings: [] }).mockRejectedValueOnce(
      new ApiError("refused", 422, {
        message: "Cannot publish",
        revision: content.revision,
      findings: [{ code: "DM_NO_PK", severity: "error", phase: "publish", message: "Order has no primary key", object_ids: [], path: null }],
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: /Publish$/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Publish revision 1" }));
    expect(await screen.findByText("Order has no primary key")).toBeInTheDocument();
    expect(screen.getByText("Cannot publish — Order has no primary key")).toBeInTheDocument();
  });

  it("finds entities the view leaves out too, from the outline already loaded", async () => {
    offView = ["Supplier", "Orchard"];
    renderWorkspace();
    await revisionChip(3);
    const rail = screen.getByRole("list", { name: "Entities" });
    expect(await within(rail).findByText("Supplier")).toBeInTheDocument();
    await userEvent.type(screen.getByRole("textbox", { name: "Find entity" }), "or");
    expect([...rail.querySelectorAll(".MuiListItemText-primary")].map((el) => el.textContent)).toEqual(["Orchard", "Order"]);
    expect(get.mock.calls.some(([path]) => path.includes("/search"))).toBe(false);
  });

  it("switches views", async () => {
    renderWorkspace();
    await revisionChip(3);
    await userEvent.click(screen.getByRole("combobox", { name: "View" }));
    await userEvent.click(await screen.findByRole("option", { name: "Second" }));
    await waitFor(() =>
      expect(get).toHaveBeenCalledWith(`/data-models/${MODEL}/content?view_id=v2`, expect.anything()),
    );
  });

  it("is read-only without the edit permission", async () => {
    auth.permissions = { "data_models.view": true };
    renderWorkspace();
    await revisionChip(3);
    expect(screen.getByRole("button", { name: /Add entity$/ })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Publish$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete relationship" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove from this view" })).not.toBeInTheDocument();
    expect(rf.props!.nodesConnectable).toBe(false);
    const node = rf.props!.nodes[0];
    await act(async () => rf.props!.onNodeDragStop!({}, node));
    act(() => rf.props!.onConnect!({ source: "ord", target: "cust", sourceHandle: null, targetHandle: null }));
    expect(patch).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("an archived model cannot be edited", async () => {
    status = "archived";
    renderWorkspace();
    await revisionChip(3);
    expect(screen.getByRole("button", { name: /Add entity$/ })).toBeDisabled();
  });

  it("offers Import from inventory on an empty model", async () => {
    content = dmContent({ entities: [], attributes: [], keys: [], relationships: [], traces: [] });
    renderWorkspace();
    const panel = await screen.findByTestId("dm-empty-model");
    expect(within(panel).getByText("This model is empty")).toBeInTheDocument();
    await userEvent.click(within(panel).getByRole("button", { name: /Import from inventory$/ }));
    expect(await screen.findByTestId("card-multi-picker")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: /Add entity$/ })).toBeEnabled();
  });

  it("tells a reader an empty model has no entities, with no edit buttons", async () => {
    auth.permissions = { "data_models.view": true };
    content = dmContent({ entities: [], attributes: [], keys: [], relationships: [], traces: [] });
    renderWorkspace();
    const panel = await screen.findByTestId("dm-empty-model");
    expect(within(panel).getByText("Nobody has added an entity to this model yet.")).toBeInTheDocument();
    expect(within(panel).queryByRole("button")).toBeNull();
  });

  it("shows no empty-model panel once the model has entities", async () => {
    renderWorkspace();
    await revisionChip(3);
    expect(screen.queryByTestId("dm-empty-model")).toBeNull();
  });

  it("says a missing model is gone and links back to the list", async () => {
    get.mockRejectedValue(
      new ApiError("Not found", 404, { code: "DM_MODEL_NOT_FOUND", message: "Data model not found" }),
    );
    renderWorkspace();
    expect(await screen.findByText(/This data model does not exist any more/)).toBeInTheDocument();
    expect(screen.queryByText("Data model not found")).toBeNull();
    expect(screen.getByRole("link", { name: "Back to data models" })).toHaveAttribute("href", "/data-models");
  });

  it("shows any other load error as it came", async () => {
    get.mockRejectedValue(new ApiError("Server error", 500, { message: "Something broke" }));
    renderWorkspace();
    expect(await screen.findByText("Something broke")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to data models" })).toBeInTheDocument();
  });
});

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const isContent = (path: string) => path.startsWith(`/data-models/${MODEL}/content?view_id=`);
const deleteButtons = () => screen.getAllByRole("button", { name: "Delete relationship" });

describe("DataModelWorkspace — history and refresh failures", () => {
  it("a failed undo keeps its step, and the retry sends it again under the same key", async () => {
    post.mockImplementationOnce(async () => commandResult([{ op: "inv" }]));
    renderWorkspace();
    await revisionChip(3);
    await userEvent.click(deleteButtons()[0]);
    await revisionChip(4);
    await waitFor(() => expect(undoButton()).toBeEnabled());

    post.mockRejectedValueOnce(new Error("network down"));
    await userEvent.click(undoButton());
    expect(await screen.findByText("network down")).toBeInTheDocument();
    // Nothing moved: the step is still there to undo, nothing to redo.
    await waitFor(() => expect(undoButton()).toBeEnabled());
    expect(redoButton()).toBeDisabled();

    post.mockImplementationOnce(async () => commandResult([{ op: "re-inv" }]));
    await userEvent.click(undoButton());
    await revisionChip(5);
    const [, failed, retried] = commandBodies();
    expect(failed).toMatchObject({ expected_revision: 4, ops: [{ op: "inv" }] });
    expect(retried).toEqual(failed);
    await waitFor(() => expect(redoButton()).toBeEnabled());
    expect(undoButton()).toBeDisabled();
  });

  it("a failed redo keeps its step too", async () => {
    post.mockImplementation(async () => commandResult([{ op: "inv" }]));
    renderWorkspace();
    await revisionChip(3);
    await userEvent.click(deleteButtons()[0]);
    await revisionChip(4);
    await userEvent.click(undoButton());
    await revisionChip(5);
    await waitFor(() => expect(redoButton()).toBeEnabled());

    post.mockRejectedValueOnce(new ApiError("bad", 500, { message: "Server hiccup" }));
    await userEvent.click(redoButton());
    expect(await screen.findByText("Server hiccup")).toBeInTheDocument();
    await waitFor(() => expect(redoButton()).toBeEnabled());
    expect(undoButton()).toBeDisabled();
    await userEvent.click(redoButton());
    await revisionChip(6);
    await waitFor(() => expect(undoButton()).toBeEnabled());
    expect(redoButton()).toBeDisabled();
  });

  it("a conflict during redo still clears both stacks", async () => {
    post.mockImplementation(async () => commandResult([{ op: "inv" }]));
    renderWorkspace();
    await revisionChip(3);
    await userEvent.click(deleteButtons()[0]);
    await revisionChip(4);
    await userEvent.click(undoButton());
    await revisionChip(5);
    content = { ...content, revision: 8 };
    post.mockRejectedValueOnce(conflict());
    await userEvent.click(redoButton());
    expect(await screen.findByText(/Someone else changed this model/)).toBeInTheDocument();
    await revisionChip(8);
    expect(undoButton()).toBeDisabled();
    expect(redoButton()).toBeDisabled();
  });

  it("one undo at a time: a second click while the first is on its way sends nothing", async () => {
    post.mockImplementationOnce(async () => commandResult([{ op: "inv" }]));
    renderWorkspace();
    await revisionChip(3);
    await userEvent.click(deleteButtons()[0]);
    await revisionChip(4);
    await waitFor(() => expect(undoButton()).toBeEnabled());

    const slow = deferred<unknown>();
    post.mockImplementationOnce(() => slow.promise as Promise<never>);
    // Two key presses before the first answer: only one request goes out.
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(commandBodies()).toHaveLength(2);
    await act(async () => slow.resolve(commandResult([{ op: "re-inv" }])));
    await revisionChip(5);
    expect(commandBodies()).toHaveLength(2);
  });

  it("a second edit waits for the content of the first, and is sent at the new revision", async () => {
    post.mockImplementation(async () => commandResult([{ op: "inv" }]));
    renderWorkspace();
    await revisionChip(3);
    const refresh = deferred<DmContent>();
    const base = get.getMockImplementation()!;
    get.mockImplementation(async (path: string) => (isContent(path) ? refresh.promise : base(path)));

    await userEvent.click(deleteButtons()[0]);
    await waitFor(() => expect(commandBodies()).toHaveLength(1));
    // The command answered (revision 4), the content still shows 3: no edit
    // may be built from it, and the history waits with it.
    await waitFor(() => expect(deleteButtons()[0]).toBeDisabled());
    expect(undoButton()).toBeDisabled();
    expect(screen.getByRole("button", { name: /Add entity$/ })).toBeDisabled();
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(commandBodies()).toHaveLength(1);

    get.mockImplementation(base);
    await act(async () => refresh.resolve(content));
    await revisionChip(4);
    await waitFor(() => expect(deleteButtons()[0]).toBeEnabled());
    await userEvent.click(deleteButtons()[0]);
    await revisionChip(5);
    expect(commandBodies().map((b) => b.expected_revision)).toEqual([3, 4]);
    expect(screen.queryByText(/Someone else changed this model/)).not.toBeInTheDocument();
    await waitFor(() => expect(undoButton()).toBeEnabled());
  });

  it("an older content answer never sends a command at its revision", async () => {
    post.mockImplementation(async () => commandResult([{ op: "inv" }]));
    renderWorkspace();
    await revisionChip(3);
    const stale = { ...content };
    await userEvent.click(deleteButtons()[0]);
    await revisionChip(4);
    // A lagging read brings back revision 3 after the page knew 4.
    get.mockImplementation(async (path: string) => (isContent(path) ? stale : detail()));
    // Placing a box the content does not hold makes the page read it again.
    await act(async () => {
      rf.props!.onNodeDragStop!(null, { id: "ghost", position: { x: 1, y: 1 }, data: {} } as unknown as Node);
    });
    await revisionChip(3);
    // Edits stay paused until the content catches up with revision 4.
    expect(deleteButtons()[0]).toBeDisabled();
    expect(undoButton()).toBeDisabled();
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(commandBodies()).toHaveLength(1);
  });

  it("a model whose content cannot be read says so, and Retry loads it", async () => {
    const base = get.getMockImplementation()!;
    get.mockImplementation(async (path: string) => {
      if (isContent(path)) throw new ApiError("boom", 500, { message: "Database unavailable" });
      return base(path);
    });
    renderWorkspace();
    const alert = await screen.findByTestId("dm-content-error");
    expect(alert).toHaveTextContent("The model's content could not be loaded. Database unavailable");
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();

    get.mockImplementation(base);
    await userEvent.click(within(alert).getByRole("button", { name: "Retry" }));
    expect(await revisionChip(3)).toBeInTheDocument();
    expect(screen.queryByTestId("dm-content-error")).not.toBeInTheDocument();
  });

  it("a failed refresh keeps the last content on screen, pauses editing, and Retry recovers", async () => {
    post.mockImplementation(async () => commandResult([{ op: "inv" }]));
    renderWorkspace();
    await revisionChip(3);
    const base = get.getMockImplementation()!;
    get.mockImplementation(async (path: string) => {
      if (isContent(path)) throw new Error("offline");
      return base(path);
    });
    await userEvent.click(deleteButtons()[0]);
    const banner = await screen.findByTestId("dm-content-stale");
    expect(banner).toHaveTextContent(/editing is paused/);
    // What was loaded stays visible, but nothing can be edited from it.
    expect(screen.getByText("Working draft · edit 3")).toBeInTheDocument();
    expect(screen.getByLabelText("Entity Customer, 2 attributes")).toBeInTheDocument();
    expect(deleteButtons()[0]).toBeDisabled();
    expect(screen.getByRole("button", { name: /Publish$/ })).toBeDisabled();

    get.mockImplementation(base);
    await userEvent.click(within(banner).getByRole("button", { name: "Retry" }));
    await revisionChip(4);
    await waitFor(() => expect(screen.queryByTestId("dm-content-stale")).not.toBeInTheDocument());
    await waitFor(() => expect(deleteButtons()[0]).toBeEnabled());
  });

  it("layout saves go one after another, each at the revision the last returned", async () => {
    renderWorkspace();
    await revisionChip(3);
    const first = deferred<DmView>();
    const base = patch.getMockImplementation()!;
    patch.mockImplementationOnce(() => first.promise as Promise<never>);
    await act(async () => {
      rf.props!.onNodeDragStop!(null, { id: "cust", position: { x: 10, y: 10 }, data: {} } as unknown as Node);
      rf.props!.onNodeDragStop!(null, { id: "ord", position: { x: 20, y: 20 }, data: {} } as unknown as Node);
    });
    // The second save has not gone yet: it waits for the first answer.
    expect(patch).toHaveBeenCalledTimes(1);
    await act(async () => first.resolve(await base(`/x`, { elements: { cust: { x: 10, y: 10, collapsed: false } } })));
    await waitFor(() => expect(patch).toHaveBeenCalledTimes(2));
    expect(patch.mock.calls.map(([, b]) => (b as { expected_view_revision: number }).expected_view_revision)).toEqual([4, 5]);
    expect(screen.queryByText(/layout changed/i)).not.toBeInTheDocument();
  });

  it("publishing waits while an edit is on its way", async () => {
    renderWorkspace();
    await revisionChip(3);
    const slow = deferred<unknown>();
    post.mockImplementationOnce(() => slow.promise as Promise<never>);
    await userEvent.click(deleteButtons()[0]);
    expect(screen.getByRole("button", { name: /Publish$/ })).toBeDisabled();
    await act(async () => slow.resolve(commandResult([{ op: "inv" }])));
    await revisionChip(4);
    await waitFor(() => expect(screen.getByRole("button", { name: /Publish$/ })).toBeEnabled());
  });

  const publishCalls = () => post.mock.calls.filter(([p]) => p === `/data-models/${MODEL}/publish`);
  const publishButton = () => screen.getByRole("button", { name: /(Publish|Publishing…)$/ });

  it("repeated clicks on Publish send one request, with pending feedback until it answers", async () => {
    renderWorkspace();
    await revisionChip(3);
    const slow = deferred<{ number: number }>();
    post.mockResolvedValueOnce({ revision: content.revision, findings: [] }).mockImplementationOnce(() => slow.promise as Promise<never>);
    await userEvent.click(publishButton());
    const button = await screen.findByRole("button", { name: "Publish revision 1" });
    // Three clicks in the same tick: the ref answers before any render.
    act(() => {
      button.click();
      button.click();
      button.click();
    });
    await waitFor(() => expect(publishCalls()).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(publishButton()).toHaveTextContent("Publishing…");
    expect(publishButton()).toBeDisabled();
    expect(publishButton()).toHaveAttribute("aria-busy", "true");
    // Edits, undo and layout wait for the snapshot.
    expect(deleteButtons()[0]).toBeDisabled();
    expect(undoButton()).toBeDisabled();
    expect(rf.props!.nodesDraggable).toBe(false);
    await act(async () => {
      rf.props!.onNodeDragStop!(null, { id: "cust", position: { x: 5, y: 5 }, data: {} } as unknown as Node);
    });
    expect(patch).not.toHaveBeenCalled();
    await act(async () => slow.resolve({ number: 7 }));
    expect(await screen.findByText("Published as revision 7.")).toBeInTheDocument();
    expect(publishButton()).toHaveTextContent(/Publish$/);
    expect(publishButton()).toBeEnabled();
    expect(deleteButtons()[0]).toBeEnabled();
    expect(rf.props!.nodesDraggable).toBe(true);
    expect(publishCalls()).toHaveLength(1);
  });

  it("a failed publication restores the controls, keeps the error, and can be retried", async () => {
    renderWorkspace();
    await revisionChip(3);
    const slow = deferred<{ number: number }>();
    post.mockResolvedValueOnce({ revision: content.revision, findings: [] }).mockImplementationOnce(() => slow.promise as Promise<never>);
    await userEvent.click(publishButton());
    await userEvent.click(await screen.findByRole("button", { name: "Publish revision 1" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(publishButton()).toBeDisabled();
    await act(async () => slow.reject(new Error("Server unavailable")));
    expect(await screen.findByText("Server unavailable")).toBeInTheDocument();
    expect(publishButton()).toBeEnabled();
    expect(deleteButtons()[0]).toBeEnabled();
    post.mockResolvedValueOnce({ revision: content.revision, findings: [] }).mockResolvedValueOnce({ number: 3 });
    await userEvent.click(publishButton());
    await userEvent.click(await screen.findByRole("button", { name: "Publish revision 1" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await screen.findByText("Published as revision 3.")).toBeInTheDocument();
    expect(publishCalls()).toHaveLength(2);
  });

  it("a queued layout save finishes before the publication is sent", async () => {
    renderWorkspace();
    await revisionChip(3);
    const save = deferred<DmView>();
    const base = patch.getMockImplementation()!;
    patch.mockImplementationOnce(() => save.promise as Promise<never>);
    await act(async () => {
      rf.props!.onNodeDragStop!(null, { id: "cust", position: { x: 40, y: 40 }, data: {} } as unknown as Node);
    });
    expect(patch).toHaveBeenCalledTimes(1);
    post.mockResolvedValueOnce({ revision: content.revision, findings: [] }).mockResolvedValueOnce({ number: 4 });
    await userEvent.click(publishButton());
    await userEvent.click(await screen.findByRole("button", { name: "Publish revision 1" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    // Still pending: the publication has not gone, and the button says so.
    expect(publishCalls()).toHaveLength(0);
    expect(publishButton()).toHaveTextContent("Publishing…");
    await act(async () => save.resolve(await base(`/x`, { elements: { cust: { x: 40, y: 40, collapsed: false } } })));
    await waitFor(() => expect(publishCalls()).toHaveLength(1));
    expect(await screen.findByText("Published as revision 4.")).toBeInTheDocument();
    // Saved first, published after.
    expect(patch.mock.invocationCallOrder[0]).toBeLessThan(
      post.mock.invocationCallOrder[post.mock.calls.findIndex(([p]) => p === `/data-models/${MODEL}/publish`)],
    );
  });
  it("refuses publication when the queued view save fails", async () => {
    renderWorkspace();
    await revisionChip(3);
    const save = deferred<DmView>();
    patch.mockImplementationOnce(() => save.promise as Promise<never>);
    await act(async () => { rf.props!.onNodeDragStop!(null, { id: "cust", position: { x: 40, y: 40 }, data: {} } as unknown as Node); });
    post.mockResolvedValueOnce({ revision: content.revision, findings: [] });
    await userEvent.click(publishButton());
    await userEvent.click(await screen.findByRole("button", { name: "Publish revision 1" }));
    await act(async () => save.reject(new Error("Layout unavailable")));
    expect(await screen.findByText("A view could not be saved. Retry the layout change successfully before publishing.")).toBeInTheDocument();
    expect(publishCalls()).toHaveLength(0);
  });

  it("keeps a failed text draft when a selection change is cancelled", async () => {
    post.mockRejectedValueOnce(new Error("offline"));
    renderWorkspace();
    await revisionChip(3);
    await act(async () => rf.props!.onNodeClick!({}, { id: "cust" } as Node));
    const field = screen.getByRole("textbox", { name: "Entity name" });
    await userEvent.clear(field);
    await userEvent.type(field, "Client{Enter}");
    expect(await screen.findByText("Save failed — draft retained")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Publish$/ })).toBeDisabled();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    try {
      await userEvent.click(within(screen.getByRole("list", { name: "Entities" })).getByText("Order"));
      expect(confirm).toHaveBeenCalled();
      expect(field).toHaveValue("Client");
      expect(screen.getByRole("button", { name: "Retry" })).toBeEnabled();
      confirm.mockReturnValue(true);
      await userEvent.click(within(screen.getByRole("list", { name: "Entities" })).getByText("Order"));
      expect(screen.getByRole("textbox", { name: "Entity name" })).toHaveValue("Order");
      expect(commandBodies()).toHaveLength(1);
    } finally { confirm.mockRestore(); }
  });

});

describe("DataModelWorkspace — the width it is given", () => {
  let width = 0;
  const RealObserver = globalThis.ResizeObserver;

  beforeEach(() => {
    localStorage.removeItem("turboea.dataModels.panelOpen");
    // Report a laid-out width for the workspace body, as a browser would.
    class FakeObserver {
      constructor(private readonly cb: ResizeObserverCallback) {}
      observe(el: Element) {
        if (width > 0) this.cb([{ target: el, contentRect: { width } } as unknown as ResizeObserverEntry], this as never);
      }
      unobserve() {}
      disconnect() {}
    }
    globalThis.ResizeObserver = FakeObserver as unknown as typeof ResizeObserver;
  });
  afterEach(async () => {
    globalThis.ResizeObserver = RealObserver;
    width = 0;
    await act(async () => {
      await i18n.changeLanguage("en");
    });
  });

  const column = () => screen.getByTestId("dm-side-column");

  it("wide: both columns docked, the panel at its chosen width", async () => {
    width = 1600;
    renderWorkspace();
    await revisionChip(3);
    await waitFor(() => expect(screen.getByTestId("dm-entity-rail")).toHaveStyle({ width: "220px" }));
    expect(column()).toHaveAttribute("data-mode", "docked");
    expect(column()).not.toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Show the side panel" }));
    expect(column()).toBeVisible();
    expect(screen.getByTestId("dm-side-panel")).toHaveStyle({ width: "460px" });
    expect(screen.queryByRole("button", { name: "Show the entity list" })).not.toBeInTheDocument();
  });

  it("medium: a readable floating inspector preserves the canvas", async () => {
    width = 950;
    renderWorkspace();
    await revisionChip(3);
    await waitFor(() => expect(screen.getByTestId("dm-entity-rail")).toHaveStyle({ width: "176px" }));
    expect(column()).toHaveAttribute("data-mode", "overlay");
    expect(column()).not.toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Show the side panel" }));
    expect(screen.getByTestId("dm-side-panel")).toHaveStyle({ width: "460px" });
  });

  it("narrow: the canvas gets the width; both columns float on request and Escape closes them", async () => {
    width = 700;
    renderWorkspace();
    await revisionChip(3);
    // No choice stored: a panel that would float starts closed, the list too.
    await waitFor(() => expect(column()).toHaveAttribute("data-mode", "overlay"));
    expect(column()).not.toBeVisible();
    expect(screen.getByTestId("dm-entity-rail")).not.toBeVisible();

    const panelToggle = screen.getByRole("button", { name: "Show the side panel" });
    expect(panelToggle).toHaveAttribute("aria-controls", "dm-side-panel");
    await userEvent.click(panelToggle);
    expect(column()).toBeVisible();
    fireEvent.keyDown(screen.getByRole("separator", { name: "Resize the side panel" }), { key: "Escape" });
    expect(column()).not.toBeVisible();
    expect(screen.getByRole("button", { name: "Show the side panel" })).toHaveFocus();

    const railToggle = screen.getByRole("button", { name: "Show the entity list" });
    expect(railToggle).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(railToggle);
    const rail = screen.getByTestId("dm-entity-rail");
    expect(rail).toBeVisible();
    expect(rail).toHaveAttribute("data-mode", "overlay");
    fireEvent.keyDown(within(rail).getByRole("textbox", { name: "Find entity" }), { key: "Escape" });
    expect(rail).not.toBeVisible();
    expect(screen.getByRole("button", { name: "Show the entity list" })).toHaveFocus();
  });

  it("narrow: picking from the floating list closes it and opens the entity's properties", async () => {
    width = 700;
    renderWorkspace();
    await revisionChip(3);
    await waitFor(() => expect(column()).toHaveAttribute("data-mode", "overlay"));
    await userEvent.click(screen.getByRole("button", { name: "Show the entity list" }));
    const rail = screen.getByTestId("dm-entity-rail");
    // By keyboard: Enter on the list item.
    const item = within(rail).getByText("Customer").closest("[role='button']") as HTMLElement;
    item.focus();
    await userEvent.keyboard("{Enter}");
    expect(rail).not.toBeVisible();
    expect(column()).toBeVisible();
    expect(screen.getByTestId("dm-side-panel")).toHaveFocus();
    expect(screen.getByRole("textbox", { name: "Entity name" })).toHaveValue("Customer");
    // Opening the list again closes the floating panel: never one over the other.
    await userEvent.click(screen.getByRole("button", { name: "Show the entity list" }));
    expect(rail).toBeVisible();
    expect(column()).not.toBeVisible();
    // Escape in the panel still closes it.
    await userEvent.click(within(rail).getByText("Order"));
    fireEvent.keyDown(screen.getByTestId("dm-side-panel"), { key: "Escape" });
    expect(column()).not.toBeVisible();
    // The choice was not remembered.
    expect(localStorage.getItem("turboea.dataModels.panelOpen")).toBeNull();
  });

  it("narrow: clicking a box on the canvas opens its properties", async () => {
    width = 700;
    renderWorkspace();
    await revisionChip(3);
    await waitFor(() => expect(column()).toHaveAttribute("data-mode", "overlay"));
    expect(column()).not.toBeVisible();
    const props = rf.props as unknown as { onNodeClick: (e: unknown, n: Node) => void };
    await act(async () => props.onNodeClick(null, { id: "ord" } as Node));
    expect(column()).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Entity name" })).toHaveValue("Order");
    expect(screen.getByTestId("dm-side-panel")).not.toHaveFocus();
  });

  it("wide: picking from the docked list opens the selected properties", async () => {
    width = 1600;
    renderWorkspace();
    await revisionChip(3);
    await waitFor(() => expect(column()).toHaveAttribute("data-mode", "docked"));
    expect(column()).not.toBeVisible();
    const rail = screen.getByTestId("dm-entity-rail");
    await userEvent.click(within(rail).getByText("Customer"));
    expect(rail).toBeVisible();
    // Selection opens the inspector at every width.
    expect(column()).toBeVisible();
    expect(within(rail).getByText("Customer").closest("[role='button']")).toHaveClass("Mui-selected");
  });

  it("narrow, with the panel chosen open before: it opens floating", async () => {
    width = 700;
    localStorage.setItem("turboea.dataModels.panelOpen", "open");
    renderWorkspace();
    await revisionChip(3);
    await waitFor(() => expect(column()).toHaveAttribute("data-mode", "overlay"));
    expect(column()).toBeVisible();
  });

  it("the diagram is fitted again after the panel is closed or opened", async () => {
    width = 1600;
    renderWorkspace();
    await revisionChip(3);
    await userEvent.click(screen.getByRole("button", { name: "Show the side panel" }));
    await waitFor(() => expect(column()).toBeVisible());
    await waitFor(() => expect(rf.fitView).toHaveBeenCalled());
    rf.fitView.mockClear();
    await userEvent.click(screen.getByRole("button", { name: "Hide the side panel" }));
    await waitFor(() => expect(rf.fitView).toHaveBeenCalledTimes(1));
    await userEvent.click(screen.getByRole("button", { name: "Show the side panel" }));
    await waitFor(() => expect(rf.fitView).toHaveBeenCalledTimes(2));
  });

  it("right to left: the same layout, labels in Arabic", async () => {
    await act(async () => {
      await i18n.changeLanguage("ar");
    });
    width = 700;
    renderWorkspace();
    await waitFor(() => expect(column()).toHaveAttribute("data-mode", "overlay"));
    const railToggle = screen.getByRole("button", { name: "إظهار قائمة الكيانات" });
    await userEvent.click(railToggle);
    expect(screen.getByTestId("dm-entity-rail")).toBeVisible();
    expect(screen.getByRole("button", { name: "إخفاء قائمة الكيانات" })).toHaveAttribute("aria-pressed", "true");
  });
  it("collapses the docked entity list and expands the inspector without dropping the selection", async () => {
    width = 1600;
    renderWorkspace();
    await revisionChip(3);
    await userEvent.click(within(screen.getByRole("list", { name: "Entities" })).getByText("Customer"));
    expect(screen.getByRole("textbox", { name: "Entity name" })).toHaveValue("Customer");
    await userEvent.click(screen.getByRole("button", { name: "Hide the entity list" }));
    expect(screen.getByTestId("dm-entity-rail")).not.toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Expand attribute editor" }));
    expect(screen.getByTestId("dm-side-panel")).toHaveStyle({ width: "700px" });
    expect(screen.getByRole("textbox", { name: "Entity name" })).toHaveValue("Customer");
    await userEvent.click(screen.getByRole("button", { name: "Compact attribute editor" }));
    expect(screen.getByTestId("dm-side-panel")).toHaveStyle({ width: "460px" });
    expect(post).not.toHaveBeenCalled();
  });

});

describe("DataModelWorkspace — editing a relationship", () => {
  it("the relationship list opens the sheet on it, and Apply sends one update", async () => {
    post.mockImplementation(async () => commandResult([{ op: "inv" }]));
    renderWorkspace();
    await revisionChip(3);
    await userEvent.click(screen.getByRole("button", { name: "Edit relationship places" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "Edit relationship" })).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Apply" }));
    await revisionChip(4);
    expect(commandBodies()[0]).toMatchObject({
      expected_revision: 3,
      ops: [{ op: "relationship.update", id: "rel", name: "places", referenced_key_id: "pk-c" }],
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(undoButton()).toBeEnabled());
  });

  it("double-clicking a line opens its sheet; a reader cannot edit", async () => {
    renderWorkspace();
    await revisionChip(3);
    const props = rf.props as unknown as { onEdgeDoubleClick: (e: unknown, ed: Edge) => void };
    await act(async () => props.onEdgeDoubleClick(null, { id: "rel" } as Edge));
    expect(await screen.findByRole("heading", { name: "Edit relationship" })).toBeInTheDocument();
  });

  it("a reader gets no edit buttons and a double-click opens nothing", async () => {
    auth.permissions = {};
    renderWorkspace();
    await revisionChip(3);
    expect(screen.queryByRole("button", { name: "Edit relationship places" })).not.toBeInTheDocument();
    const props = rf.props as unknown as { onEdgeDoubleClick: (e: unknown, ed: Edge) => void };
    await act(async () => props.onEdgeDoubleClick(null, { id: "rel" } as Edge));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("DataModelWorkspace sharing", () => {
  it("opens read-only when the model is shared to view, whatever the role allows", async () => {
    myAccess = "view";
    renderWorkspace();
    expect(await screen.findByText("This model is shared with you to view only.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Publish/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Share…" })).not.toBeInTheDocument();
    await waitFor(() => expect(rf.props?.nodesConnectable).toBe(false));
  });

  it("offers Share to the owner and opens the dialog", async () => {
    myAccess = "manage";
    const base = get.getMockImplementation()!;
    get.mockImplementation(async (path: string, opts?: unknown) =>
      path === `/data-models/${MODEL}/access`
        ? { access: "open", owner: { id: "u1", display_name: "Me" }, shares: [], can_change_owner: true }
        : // The dialog's people picker loads the user list.
          path === "/users"
          ? [{ id: "u1", display_name: "Me" }]
          : base(path, opts as never),
    );
    renderWorkspace();
    await userEvent.click(await screen.findByRole("button", { name: "Share…" }));
    expect(await screen.findByRole("dialog", { name: /Share data model/ })).toBeInTheDocument();
    expect(screen.queryByText("This model is shared with you to view only.")).not.toBeInTheDocument();
  });

  it("hides Share from someone who only edits", async () => {
    renderWorkspace();
    expect(await screen.findByRole("button", { name: /Publish/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Share…" })).not.toBeInTheDocument();
  });
});

describe("DataModelWorkspace — finding the way", () => {
  it("a link to one element opens its editor", async () => {
    localStorage.clear();
    renderWorkspace("?entity=ord");
    await revisionChip(3);
    expect(screen.getByRole("textbox", { name: "Entity name" })).toHaveValue("Order");
  });

  it("an element the view leaves out says so, and is placed on request", async () => {
    offView = ["Supplier"];
    renderWorkspace();
    await revisionChip(3);
    await userEvent.click(await within(screen.getByRole("list", { name: "Entities" })).findByText("Supplier"));
    const panel = within(screen.getByTestId("dm-side-panel"));
    expect(panel.getByText("Supplier is not on this view. Place it to see and edit its details.")).toBeInTheDocument();
    await userEvent.click(panel.getByRole("button", { name: "Show in this view" }));
    await waitFor(() =>
      expect(patch).toHaveBeenCalledWith(`/data-models/${MODEL}/views/v1`, {
        expected_view_revision: 4,
        elements: { supplier: expect.objectContaining({ collapsed: false }) },
      }),
    );
  });

  it("a view with nothing on it offers to place every element", async () => {
    view = { ...view, elements: {} };
    renderWorkspace();
    await revisionChip(3);
    const empty = within(await screen.findByTestId("dm-empty-view"));
    await userEvent.click(empty.getByRole("button", { name: "Place all on this view" }));
    await waitFor(() => expect(patch).toHaveBeenCalledTimes(1));
    expect(Object.keys((patch.mock.calls[0][1] as { elements: object }).elements).sort()).toEqual(["cust", "ord"]);
  });

  it("a finding opens the element it is about, on the tab that resolves it", async () => {
    renderWorkspace();
    await revisionChip(3);
    post.mockResolvedValueOnce({
      revision: 3,
      findings: [{ code: "DM_ENTITY_UNTRACED", severity: "info", phase: "advisory", message: "server text", object_ids: ["ord"], path: null }],
    });
    await userEvent.click(screen.getByRole("button", { name: "Validate" }));
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.click(await dialog.findByRole("button", { name: "Order" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("textbox", { name: "Entity name" })).toHaveValue("Order");
    expect(screen.getByRole("tab", { name: "Traceability" })).toHaveAttribute("aria-selected", "true");
  });

  it("offers suggested links only when there are some, and links what is ticked", async () => {
    suggestions = [
      {
        entity_id: "cust",
        entity_name: "Customer",
        kind: "refines",
        to_model: { id: "cm", name: "Sales concepts", kind: "conceptual" },
        to_entity_id: "c-cust",
        to_entity_name: "Client",
        cards: [{ id: "k1", name: "Customer data" }],
        additional: false,
        existing: [],
      },
    ] as DmLinkSuggestion[];
    post.mockImplementation(async () => commandResult([]));
    renderWorkspace();
    await revisionChip(3);
    await userEvent.click(await screen.findByRole("button", { name: "Suggested links (1)" }));
    const dialog = within(await screen.findByRole("dialog"));
    const box = await dialog.findByRole("checkbox");
    expect(box).not.toBeChecked();
    expect(commandBodies()).toHaveLength(0);
    await userEvent.click(box);
    await userEvent.click(dialog.getByRole("button", { name: "Link 1 match" }));
    await waitFor(() => expect(commandBodies()).toHaveLength(1));
    expect(commandBodies()[0].ops).toEqual([
      { op: "link.create", entity_id: "cust", to_model_id: "cm", to_entity_id: "c-cust", kind: "refines", to_revision_number: null },
    ]);
  });

  it("an observed model opens on where it was read from", async () => {
    localStorage.clear();
    content = dmContent({ kind: "physical" });
    content.relationships = content.relationships.map((r) => ({ ...r, source_ref: { fqn: r.name } }));
    modelOver = {
      architecture_state: "observed",
      source: { connection: "Demo catalog", service: "svc", database: "demo_db", schema: "app", fetched_at: null },
    } as Partial<DmModelDetail>;
    renderWorkspace();
    await revisionChip(3);
    expect(screen.getByTestId("dm-side-panel")).toBeVisible();
    expect(screen.getByTestId("dm-provenance")).toHaveTextContent("Demo catalog · demo_db · app");
    // A foreign key the source reported can be read and annotated, not removed.
    const list = within(screen.getByRole("list", { name: "Relationships" }));
    list.getAllByRole("button", { name: "Delete relationship" }).forEach((b) => expect(b).toBeDisabled());
  });

  it("focus mode turns on and off without touching the model", async () => {
    renderWorkspace();
    await revisionChip(3);
    await userEvent.click(screen.getByRole("button", { name: /^Focus mode/ }));
    await userEvent.click(screen.getByRole("button", { name: "Leave focus mode" }));
    expect(screen.getByRole("button", { name: /^Focus mode/ })).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
    expect(patch).not.toHaveBeenCalled();
  });
});
