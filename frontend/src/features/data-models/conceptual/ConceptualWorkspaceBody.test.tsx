/**
 * The Level 1 workspace: a conceptual model opens the conceptual canvas, draws
 * the relationships it saved (several per pair, provenance badged, unstated
 * cardinality never shown as 0..*), hides context on request, adds from the
 * inventory through the discovery preview in one command, and removes the
 * selection with one command.
 *
 * React Flow cannot lay out under jsdom: the fake renders each node and edge
 * through the body's own node and edge types and keeps the props it was given.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps, ComponentType, ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import type { Edge, Node } from "@xyflow/react";
import type { DmContent, DmModelDetail, DmView } from "@/types";
import type { DiscoveryPlan } from "./discoveryOps";

const rf = vi.hoisted(() => ({
  fitView: vi.fn(),
  props: null as null | {
    nodes: Node[];
    edges: Edge[];
    onNodeDragStop?: (e: unknown, n: Node) => void;
    onNodeClick?: (e: unknown, n: Node) => void;
    onEdgeClick?: (e: unknown, ed: Edge) => void;
    onPaneClick?: () => void;
    nodesConnectable?: boolean;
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
          return <div key={n.id}>{NodeComp ? <NodeComp id={n.id} data={n.data} width={300} height={200} /> : null}</div>;
        })}
        <svg>
          {(props.edges ?? []).map((e) => {
            const EdgeComp = props.edgeTypes?.[e.type ?? ""] as Comp | undefined;
            return EdgeComp ? <EdgeComp key={e.id} id={e.id} source={e.source} target={e.target} data={e.data} /> : null;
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
      zoomIn: vi.fn(),
      zoomOut: vi.fn(),
    }),
    // Every box is 200 × 112, spread out by id so no two share a centre.
    useInternalNode: (id: string) => ({
      internals: { positionAbsolute: { x: id.length * 300, y: id.charCodeAt(0) } },
      measured: { width: 200, height: 112 },
    }),
    useUpdateNodeInternals: () => vi.fn(),
    Background: () => null,
    Controls: () => null,
    MiniMap: () => null,
    Handle: () => null,
    EdgeLabelRenderer: ({ children }: { children: ReactNode }) => <foreignObject>{children}</foreignObject>,
  };
});

vi.mock("@/hooks/AuthContext", () => ({
  useAuthContext: () => ({ user: { id: "u1", permissions: { "*": true } } }),
}));

vi.mock("@/hooks/useMetamodel", () => ({
  useMetamodel: () => ({
    types: [{ key: "BusinessProcess", label: "Business Process", icon: "account_tree", color: "#123456", translations: {} }],
    relationTypes: [{ key: "relUses", label: "uses", reverse_label: "is used by", translations: {} }],
    loading: false,
  }),
}));

const picker = vi.hoisted(() => ({
  open: false,
  types: [] as string[],
  onChange: null as null | ((ids: string[], picked: unknown[]) => void),
}));
vi.mock("@/components/CardMultiPicker", () => ({
  default: (props: { open: boolean; types: string[]; onChange: NonNullable<typeof picker.onChange> }) => {
    picker.open = props.open;
    picker.types = props.types;
    picker.onChange = props.onChange;
    return props.open ? <div data-testid="card-multi-picker" /> : null;
  },
}));

const preview = vi.hoisted(() => ({
  cardIds: null as null | string[],
  onApply: null as null | ((plan: DiscoveryPlan) => Promise<boolean>),
}));
vi.mock("./DiscoveryPreviewDialog", () => ({
  default: (props: { cardIds: string[]; onApply: (plan: DiscoveryPlan) => Promise<boolean> }) => {
    preview.cardIds = props.cardIds;
    preview.onApply = props.onApply;
    return <div data-testid="discovery-preview" />;
  },
}));

vi.mock("@/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/client")>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn(), patch: vi.fn() } };
});

import { api } from "@/api/client";
import DataModelWorkspace from "../DataModelWorkspace";

const MODEL = "m1";
let content: DmContent;
let view: DmView;

const get = vi.mocked(api.get);
const post = vi.mocked(api.post);
const patch = vi.mocked(api.patch);

function detail(): DmModelDetail {
  return {
    id: MODEL,
    name: "Service sustainability",
    kind: "conceptual",
    status: "draft",
    description: null,
    revision: content.revision,
    updated_at: null,
    access: "open",
    my_access: "edit",
    views: [view],
    revisions: [],
  };
}

const crel = (over: Record<string, unknown>) => ({
  name: "rel",
  source_entity_id: null,
  source_context_id: null,
  target_entity_id: null,
  target_context_id: null,
  reverse_name: null,
  definition: null,
  directed: true,
  source_cardinality: null,
  target_cardinality: null,
  relation_type: null,
  origin: "manual",
  inventory_source_card_id: null,
  inventory_target_card_id: null,
  inventory_fingerprint: null,
  ...over,
});

function conceptual(): DmContent {
  return {
    schema_version: 3,
    kind: "conceptual",
    revision: 5,
    entities: [
      { id: "sup", name: "Supplier", definition: "Who we buy from", group_id: "g1" },
      { id: "con", name: "Contract", definition: null },
    ],
    attributes: [],
    keys: [],
    relationships: [],
    traces: [
      {
        id: "t1",
        entity_id: "sup",
        card_id: "card-sup",
        mapping_kind: "realizes_concept",
        rationale: null,
        card: { id: "card-sup", type: "DataObject", name: "Supplier" },
      },
    ],
    descriptions: {},
    context_refs: [
      {
        id: "ctx",
        card_id: "card-proc",
        role: "context",
        ordinal: 0,
        card: { id: "card-proc", type: "BusinessProcess", name: "Manage suppliers", status: "ACTIVE" },
      },
    ],
    groups: [{ id: "g1", name: "Supply", description: null, ordinal: 0, domain_card_id: null }],
    concept_relationships: [
      crel({ id: "r1", name: "is party to", source_entity_id: "sup", target_entity_id: "con" }),
      crel({ id: "r2", name: "is billed by", source_entity_id: "con", target_entity_id: "sup", target_cardinality: "1" }),
      crel({
        id: "r3",
        name: "uses",
        source_context_id: "ctx",
        target_entity_id: "sup",
        relation_type: "relUses",
        origin: "inventory",
        inventory_source_card_id: "card-proc",
        inventory_target_card_id: "card-sup",
        inventory_fingerprint: "f".repeat(64),
      }),
    ] as DmContent["concept_relationships"],
  };
}

function commandResult() {
  content = { ...content, revision: content.revision + 1 };
  return { revision: content.revision, counts: { created: 0, updated: 0, deleted: 0 }, created_ids: [], inverse_ops: [{ op: "inv" }], replayed: false };
}

const commands = () =>
  post.mock.calls.filter(([p]) => p === `/data-models/${MODEL}/commands`).map(([, b]) => b as { ops: Record<string, unknown>[] });

beforeEach(() => {
  localStorage.removeItem("turboea.conceptual.u1.showContext");
  localStorage.removeItem("turboea.conceptual.u1.contextType");
  content = conceptual();
  view = {
    id: "v1",
    name: "Main",
    elements: { sup: { x: 0, y: 0, collapsed: false }, con: { x: 400, y: 0, collapsed: false } },
    view_revision: 2,
  };
  rf.props = null;
  rf.fitView.mockReset();
  picker.onChange = null;
  preview.onApply = null;
  preview.cardIds = null;
  get.mockReset();
  post.mockReset();
  patch.mockReset();
  get.mockImplementation(async (path: string) => {
    if (path === `/data-models/${MODEL}`) return detail();
    if (path.startsWith(`/data-models/${MODEL}/content?view_id=`)) return content;
    if (path === "/data-models/roles") {
      return { concept_types: ["DataObject"], domain_types: [], context_types: ["BusinessProcess"], eligible_relation_types: ["relUses"], configured: false };
    }
    throw new Error(`unexpected GET ${path}`);
  });
  post.mockImplementation(async () => commandResult());
  patch.mockImplementation(async (_path: string, body: unknown) => {
    const { elements } = body as { elements: Record<string, DmView["elements"][string] | null> };
    view = { ...view, elements: { ...view.elements, ...(elements as DmView["elements"]) }, view_revision: view.view_revision + 1 };
    return view;
  });
});

function renderWorkspace() {
  return render(
    <MemoryRouter initialEntries={[`/data-models/${MODEL}`]}>
      <Routes>
        <Route path="/data-models/:id" element={<DataModelWorkspace />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("ConceptualWorkspaceBody", () => {
  it("starts a relationship from the selected concept", async () => {
    renderWorkspace();
    await screen.findByTestId("concept-sup");
    await act(async () => rf.props!.onNodeClick!(null, rf.props!.nodes.find((n) => n.id === "sup")!));
    await userEvent.click(screen.getAllByRole("button", { name: "Add business relationship" })[0]);
    expect(screen.getByRole("combobox", { name: "From" })).toHaveTextContent("Supplier");
    expect(screen.getByTestId("concept-relationship-preview")).toHaveTextContent("Supplier");
  });

  it("opens a conceptual model on the conceptual canvas, with no key or attribute tools", async () => {
    renderWorkspace();
    expect(await screen.findByTestId("dm-conceptual-body")).toBeInTheDocument();
    expect(screen.getByTestId("concept-sup")).toHaveTextContent("Supplier");
    expect(screen.getByTestId("concept-sup")).toHaveTextContent("From the inventory");
    expect(screen.getByTestId("concept-con")).toHaveTextContent("Draft concept");
    // Context is its own kind of node, in its card type's name, never an entity.
    expect(screen.getByTestId("context-ctx")).toHaveTextContent("Manage suppliers");
    expect(screen.getByTestId("context-ctx")).toHaveTextContent("Business Process");
    expect(screen.queryByTestId("concept-ctx")).not.toBeInTheDocument();
    expect(screen.getByTestId("group-g1")).toHaveTextContent("Supply");
    expect(screen.getByRole("button", { name: "New concept" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Add from inventory" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: /attribute|primary key/i })).not.toBeInTheDocument();
    expect(rf.props?.nodesConnectable).toBe(false);
  });

  it("draws every saved relationship, badges the inventory one and never shows an unstated cardinality", async () => {
    renderWorkspace();
    await screen.findByTestId("dm-conceptual-body");
    // Two opposite relationships on one pair stay two lines.
    expect(screen.getByTestId("semantic-edge-r1")).toBeInTheDocument();
    expect(screen.getByTestId("semantic-edge-r2")).toBeInTheDocument();
    const offsets = (rf.props?.edges ?? []).filter((e) => e.id !== "r3").map((e) => (e.data as { offset: number }).offset);
    expect(offsets).toHaveLength(2);
    expect(offsets[0]).not.toBe(0);
    // The context edge is dashed; the concept ones are not.
    expect(screen.getByTestId("semantic-edge-r3")).toHaveAttribute("stroke-dasharray", "6 4");
    expect(screen.getByTestId("semantic-edge-r1")).not.toHaveAttribute("stroke-dasharray");
    expect(screen.getAllByLabelText("Accepted from the inventory")).toHaveLength(1);
    // r2's target end was stated; nothing else is drawn, and never 0..*.
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.queryByText("0..*")).not.toBeInTheDocument();
  });

  it("hides business context and the relationships that reach it", async () => {
    const user = userEvent.setup();
    renderWorkspace();
    await screen.findByTestId("context-ctx");
    await user.click(screen.getByRole("checkbox", { name: "Business context" }));
    await waitFor(() => expect(screen.queryByTestId("context-ctx")).not.toBeInTheDocument());
    expect(screen.queryByTestId("semantic-edge-r3")).not.toBeInTheDocument();
    expect(screen.getByTestId("semantic-edge-r1")).toBeInTheDocument();
  });

  it("adds from the inventory through the preview as one command, then places what it added", async () => {
    const user = userEvent.setup();
    renderWorkspace();
    await screen.findByTestId("dm-conceptual-body");
    await user.click(screen.getByRole("button", { name: "Add from inventory" }));
    expect(await screen.findByTestId("card-multi-picker")).toBeInTheDocument();
    expect(picker.types).toEqual(["DataObject", "BusinessProcess"]);
    act(() => picker.onChange!(["card-new"], []));
    expect(await screen.findByTestId("discovery-preview")).toBeInTheDocument();
    expect(preview.cardIds).toEqual(["card-new"]);
    const ops = [
      { op: "entity.create", id: "e-new", name: "Invoice", definition: null },
      { op: "context.create", id: "c-new", card_id: "card-app", role: "context", ordinal: 1 },
    ];
    let applied = false;
    await act(async () => {
      applied = await preview.onApply!({ ops, entityIds: ["e-new"], contextIds: ["c-new"] });
    });
    expect(applied).toBe(true);
    expect(commands()).toHaveLength(1);
    expect(commands()[0].ops).toEqual(ops);
    const placed = patch.mock.calls.map(([, b]) => Object.keys((b as { elements: object }).elements));
    expect(placed).toContainEqual(["e-new", "c-new"]);
  });

  it("shows a selected relationship read-only and removes it with one command", async () => {
    const user = userEvent.setup();
    renderWorkspace();
    await screen.findByTestId("dm-conceptual-body");
    act(() => rf.props!.onEdgeClick!({}, { id: "r1" } as Edge));
    const panel = await screen.findByTestId("dm-conceptual-panel");
    expect(within(panel).getByText("is party to")).toBeInTheDocument();
    expect(within(panel).getByText("Supplier → Contract")).toBeInTheDocument();
    expect(within(panel).getByText("Not stated : Not stated")).toBeInTheDocument();
    expect(within(panel).getByText("Designed in this model")).toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: /Remove relationship$/ }));
    await waitFor(() => expect(commands()).toHaveLength(1));
    expect(commands()[0].ops).toEqual([{ op: "concept_relationship.delete", id: "r1" }]);
  });

  it("names an inventory relationship's type and removes a context card with its relationships", async () => {
    const user = userEvent.setup();
    renderWorkspace();
    await screen.findByTestId("dm-conceptual-body");
    act(() => rf.props!.onEdgeClick!({}, { id: "r3" } as Edge));
    const panel = await screen.findByTestId("dm-conceptual-panel");
    expect(within(panel).getByText("Accepted from the inventory")).toBeInTheDocument();
    // The relationship is named "uses" too: read the type from its own row.
    const typeRow = within(panel).getByText("Inventory relation type").parentElement!;
    expect(within(typeRow).getByText("uses")).toBeInTheDocument();
    act(() => rf.props!.onNodeClick!({}, { id: "ctx", type: "dmContext" } as Node));
    expect(await within(panel).findByText("Manage suppliers")).toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: /Remove context card and its relationships$/ }));
    await waitFor(() => expect(commands()).toHaveLength(1));
    expect(commands()[0].ops).toEqual([{ op: "context.delete", id: "ctx", cascade: true }]);
  });

  it("clears a selection no longer in the loaded model instead of editing a deleted record", async () => {
    renderWorkspace();
    await screen.findByTestId("dm-conceptual-body");
    act(() => rf.props!.onNodeClick!({}, { id: "removed", type: "dmConcept" } as Node));
    await waitFor(() => expect(screen.queryByRole("button", { name: /Remove concept and its relationships$/ })).not.toBeInTheDocument());
    expect(screen.queryByRole("textbox", { name: "Name" })).not.toBeInTheDocument();
  });

  it("saves moved concepts and context cards, and moves group members together", async () => {
    renderWorkspace();
    await screen.findByTestId("dm-conceptual-body");
    await act(async () => rf.props!.onNodeDragStop!({}, { id: "ctx", type: "dmContext", position: { x: 10.4, y: 20.6 } } as Node));
    await waitFor(() => expect(patch).toHaveBeenCalled());
    expect((patch.mock.calls[0][1] as { elements: object }).elements).toEqual({ ctx: { x: 10, y: 21, collapsed: false } });
    patch.mockClear();
    await act(async () => rf.props!.onNodeDragStop!({}, { id: "g1", type: "dmGroup", position: { x: 1, y: 1 } } as Node));
    expect(patch).toHaveBeenCalledWith(`/data-models/${MODEL}/views/v1`, expect.objectContaining({ elements: expect.objectContaining({ sup: expect.objectContaining({ collapsed: false }) }) }));
  });
  it("protects an unapplied concept draft when changing canvas selection", async () => {
    const user = userEvent.setup();
    renderWorkspace();
    await screen.findByTestId("dm-conceptual-body");
    act(() => rf.props!.onNodeClick!({}, { id: "sup", type: "dmConcept" } as Node));
    const name = await screen.findByLabelText("Name");
    await user.clear(name);
    await user.type(name, "Unapplied supplier");
    act(() => rf.props!.onEdgeClick!({}, { id: "r1" } as Edge));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.getByLabelText("Name")).toHaveValue("Unapplied supplier");
    act(() => rf.props!.onEdgeClick!({}, { id: "r1" } as Edge));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Discard changes" }));
    expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();
    expect(within(screen.getByTestId("dm-conceptual-panel")).getByText("Supplier → Contract")).toBeInTheDocument();
    expect(commands()).toHaveLength(0);
  });

  it("applies an inspector draft before completing a pending selection", async () => {
    const user = userEvent.setup();
    renderWorkspace();
    await screen.findByTestId("dm-conceptual-body");
    act(() => rf.props!.onNodeClick!({}, { id: "sup", type: "dmConcept" } as Node));
    await user.clear(await screen.findByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "Vendor");
    act(() => rf.props!.onEdgeClick!({}, { id: "r1" } as Edge));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(commands()).toHaveLength(1);
    expect(commands()[0].ops).toEqual([{ op: "entity.update", id: "sup", name: "Vendor", definition: "Who we buy from", group_id: "g1" }]);
    expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();
  });

});
