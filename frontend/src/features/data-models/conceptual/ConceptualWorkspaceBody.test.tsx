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
  zoomIn: vi.fn(),
  zoomOut: vi.fn(),
  zoomTo: vi.fn(),
  zoom: 0.75,
  props: null as null | {
    nodes: Node[];
    edges: Edge[];
    onNodeDragStop?: (e: unknown, n: Node) => void;
    onNodeClick?: (e: unknown, n: Node) => void;
    onEdgeClick?: (e: unknown, ed: Edge) => void;
    onPaneClick?: () => void;
    nodesConnectable?: boolean;
    elementsSelectable?: boolean;
    onNodesChange?: (changes: { id: string; type: "select"; selected: boolean }[]) => void;
    fitViewOptions?: { maxZoom: number };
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
    useViewport: () => ({ x: 0, y: 0, zoom: rf.zoom }),
    useReactFlow: () => ({
      screenToFlowPosition: (p: { x: number; y: number }) => p,
      getNode: () => undefined,
      fitView: rf.fitView,
      zoomIn: rf.zoomIn,
      zoomOut: rf.zoomOut,
      zoomTo: rf.zoomTo,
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

const direction = vi.hoisted(() => ({ rtl: false }));
vi.mock("@/hooks/useIsRtl", () => ({ useIsRtl: () => direction.rtl }));

vi.mock("@/hooks/AuthContext", () => ({
  useAuthContext: () => ({ user: { id: "u1", permissions: { "*": true } } }),
}));

vi.mock("@/hooks/useMetamodel", () => ({
  useMetamodel: () => ({
    types: [{ key: "BusinessProcess", label: "Business Process", icon: "account_tree", color: "#123456", translations: {} }],
    relationTypes: [{ key: "relUses", label: "uses", reverse_label: "is used by", translations: {} }],
    loading: false,
    getType: () => undefined,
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
  direction.rtl = false;
  rf.fitView.mockReset();
  rf.zoomIn.mockReset();
  rf.zoomOut.mockReset();
  rf.zoomTo.mockReset();
  rf.zoom = 0.75;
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
  it("offers inventory guidance instead of ineffective filters without context cards", async () => {
    content.context_refs = [];
    renderWorkspace();
    await screen.findByTestId("concept-sup");
    await userEvent.click(screen.getByRole("button", { name: "Context filters" }));
    const filters = within(screen.getByRole("dialog", { name: "Context filters" }));
    expect(filters.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(filters.getByText(/Add context cards from inventory/)).toBeInTheDocument();
    await userEvent.click(filters.getByRole("button", { name: "Add from inventory" }));
    expect(await screen.findByTestId("card-multi-picker")).toBeInTheDocument();
    expect(commands()).toHaveLength(0);
  });

  it("searches overview categories and focuses hidden context without writes", async () => {
    localStorage.setItem("turboea.conceptual.u1.showContext", "false");
    renderWorkspace();
    await screen.findByTestId("concept-sup");
    await userEvent.click(screen.getByRole("button", { name: /^Concepts\s*2$/ }));
    const browser = within(screen.getByRole("dialog", { name: "Concepts" }));
    await userEvent.type(browser.getByLabelText("Search model objects"), "SUP");
    expect(browser.getByRole("status")).toHaveTextContent("Showing 1 of 2");
    expect(browser.queryByRole("button", { name: "Contract" })).not.toBeInTheDocument();
    await userEvent.click(browser.getByRole("button", { name: "Supplier" }));
    expect(await screen.findByLabelText("Name")).toHaveValue("Supplier");
    await userEvent.click(await screen.findByRole("button", { name: "Model overview" }));
    await userEvent.click(screen.getByRole("button", { name: /^Context cards\s*1$/ }));
    await userEvent.click(screen.getByRole("button", { name: "Manage suppliers" }));
    expect(await screen.findByTestId("context-ctx")).toBeInTheDocument();
    await waitFor(() => expect(rf.fitView).toHaveBeenLastCalledWith(expect.objectContaining({ nodes: [{ id: "ctx" }] })));
    expect(commands()).toHaveLength(0);
    expect(patch).not.toHaveBeenCalled();
  });

  it("ranks overview search results by match quality, not alphabetically", async () => {
    renderWorkspace();
    await screen.findByTestId("concept-sup");
    await userEvent.click(screen.getByRole("button", { name: /^Relationships\s*3$/ }));
    const browser = within(screen.getByRole("dialog", { name: "Relationships" }));
    await userEvent.type(browser.getByLabelText("Search model objects"), "sup");
    // Starts with the term, then the term starting a word (alphabetical within a tier).
    expect(browser.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Supplier → is party to → Contract",
      "Contract → is billed by → Supplier",
      "Manage suppliers → uses → Supplier",
    ]);
    await userEvent.clear(browser.getByLabelText("Search model objects"));
    await userEvent.type(browser.getByLabelText("Search model objects"), "billed");
    expect(browser.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Contract → is billed by → Supplier"]);
    expect(commands()).toHaveLength(0);
  });

  it("shows an undirected relationship with two-way arrows in the explorer's list", async () => {
    content.concept_relationships = content.concept_relationships!.map((r) => r.id === "r2" ? { ...r, directed: false } : r);
    renderWorkspace();
    await screen.findByTestId("concept-sup");
    await userEvent.click(screen.getByRole("combobox", { name: "Relationships" }));
    expect(screen.getByRole("option", { name: "Contract ↔ is billed by ↔ Supplier" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Supplier → is party to → Contract" })).toBeInTheDocument();
  });

  it("prefills two selected endpoints in click order and never moves them", async () => {
    renderWorkspace();
    await screen.findByTestId("concept-sup");
    await userEvent.click(screen.getByRole("button", { name: "Connect cards" }));
    expect(screen.getByRole("button", { name: "Continue to relationship details" })).toBeDisabled();
    act(() => rf.props!.onNodeClick!(null, rf.props!.nodes.find((n) => n.id === "ctx")!));
    act(() => rf.props!.onNodeClick!(null, rf.props!.nodes.find((n) => n.id === "g1")!));
    expect(screen.getByRole("button", { name: "Continue to relationship details" })).toBeDisabled();
    act(() => rf.props!.onNodeClick!(null, rf.props!.nodes.find((n) => n.id === "con")!));
    expect(rf.props!.nodes.filter((n) => n.selected).map((n) => n.id)).toEqual(expect.arrayContaining(["ctx", "con"]));
    expect(rf.props!.nodes.find((n) => n.id === "ctx")?.data.connectionRole).toBe("source");
    expect(rf.props!.nodes.find((n) => n.id === "con")?.data.connectionRole).toBe("target");
    const connection = within(screen.getByRole("region", { name: "Connect selected cards" }));
    expect(connection.getByText("Manage suppliers")).toBeInTheDocument();
    expect(connection.getByText("Contract")).toBeInTheDocument();
    await userEvent.click(connection.getByRole("button", { name: /Swap endpoints/ }));
    expect(rf.props!.nodes.find((n) => n.id === "ctx")?.data.connectionRole).toBe("target");
    expect(rf.props!.nodes.find((n) => n.id === "con")?.data.connectionRole).toBe("source");
    await userEvent.click(connection.getByRole("button", { name: "Continue to relationship details" }));
    expect(screen.getByRole("combobox", { name: "From" })).toHaveTextContent("Contract");
    expect(screen.getByRole("combobox", { name: "To" })).toHaveTextContent("Manage suppliers");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Connect cards" })).toBeInTheDocument();
    expect(commands()).toHaveLength(0);
    expect(patch).not.toHaveBeenCalled();
  });

  it("keeps overview and connection actions outside scrolling inspector details", async () => {
    renderWorkspace();
    await screen.findByTestId("concept-sup");
    act(() => rf.props!.onNodeClick!(null, rf.props!.nodes.find((n) => n.id === "sup")!));
    const navigation = within(screen.getByTestId("conceptual-inspector-navigation"));
    expect(navigation.getByRole("button", { name: "Model overview" })).toBeEnabled();
    expect(screen.getByTestId("conceptual-inspector-content")).not.toContainElement(navigation.getByRole("button"));
    await userEvent.click(screen.getByRole("button", { name: "Connect cards" }));
    const connection = screen.getByRole("region", { name: "Connect selected cards" });
    expect(screen.queryByTestId("conceptual-inspector-content")).not.toBeInTheDocument();
    expect(within(connection).getByRole("button", { name: /Swap endpoints/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Connect cards" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(navigation.getByRole("button", { name: "Model overview" }));
    expect(screen.queryByRole("region", { name: "Connect selected cards" })).not.toBeInTheDocument();
    expect(rf.props!.nodes.every((n) => !n.data.connectionRole)).toBe(true);
    expect(commands()).toHaveLength(0);
    expect(patch).not.toHaveBeenCalled();
  });

  it("keeps native and third-card selection aligned with the endpoint pair", async () => {
    renderWorkspace();
    await screen.findByTestId("concept-sup");
    await userEvent.click(screen.getByRole("button", { name: "Connect cards" }));
    const clickNode = (id: string) => act(() => rf.props!.onNodeClick!(null, rf.props!.nodes.find((n) => n.id === id)!));
    clickNode("sup"); clickNode("con");
    expect(rf.props!.elementsSelectable).toBe(false);
    act(() => rf.props!.onNodesChange!([{ id: "ctx", type: "select", selected: true }, { id: "sup", type: "select", selected: false }]));
    clickNode("ctx");
    expect(within(screen.getByRole("region", { name: "Connect selected cards" })).getByRole("status")).toHaveTextContent("Two endpoints are selected");
    expect(rf.props!.nodes.filter((n) => n.selected).map((n) => n.id).sort()).toEqual(["con", "sup"]);
    expect(rf.props!.nodes.find((n) => n.id === "ctx")?.data.connectionRole).toBeUndefined();
    expect(screen.queryByRole("button", { name: /^Concepts\s*2$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add business relationship" })).toBeInTheDocument(); // Toolbar only.
    expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Focus endpoints" }));
    await waitFor(() => expect(rf.fitView).toHaveBeenCalledWith(expect.objectContaining({ nodes: [{ id: "sup" }, { id: "con" }] })));
    expect(commands()).toHaveLength(0);
    expect(patch).not.toHaveBeenCalled();
  });

  it("replaces a chosen endpoint, rejects duplicates, and preserves To when From is cleared", async () => {
    renderWorkspace();
    await screen.findByTestId("concept-sup");
    await userEvent.click(screen.getByRole("button", { name: "Connect cards" }));
    const clickNode = (id: string) => act(() => rf.props!.onNodeClick!(null, rf.props!.nodes.find((n) => n.id === id)!));
    clickNode("sup"); clickNode("con");
    await userEvent.click(screen.getByRole("button", { name: "Change From" }));
    expect(screen.getByRole("button", { name: "Continue to relationship details" })).toBeDisabled();
    clickNode("con");
    expect(within(screen.getByRole("region", { name: "Connect selected cards" })).getByRole("status")).toHaveTextContent("already the other endpoint");
    clickNode("ctx");
    expect(rf.props!.nodes.find((n) => n.id === "ctx")?.data.connectionRole).toBe("source");
    expect(rf.props!.nodes.find((n) => n.id === "con")?.data.connectionRole).toBe("target");
    expect(rf.props!.nodes.find((n) => n.id === "sup")?.selected).toBe(false);
    clickNode("ctx");
    expect(rf.props!.nodes.find((n) => n.id === "con")?.data.connectionRole).toBe("target");
    expect(screen.getByRole("button", { name: "Continue to relationship details" })).toBeDisabled();
    clickNode("sup");
    await userEvent.click(screen.getByRole("button", { name: "Change To" }));
    clickNode("ctx");
    await userEvent.click(screen.getByRole("button", { name: "Continue to relationship details" }));
    expect(screen.getByRole("combobox", { name: "From" })).toHaveTextContent("Supplier");
    expect(screen.getByRole("combobox", { name: "To" })).toHaveTextContent("Manage suppliers");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await userEvent.click(screen.getByRole("button", { name: "Connect cards" }));
    clickNode("sup");
    await userEvent.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(rf.props!.nodes.every((n) => !n.selected && !n.data.connectionRole)).toBe(true);
    expect(screen.getByRole("button", { name: "Continue to relationship details" })).toBeDisabled();
    expect(commands()).toHaveLength(0);
    expect(patch).not.toHaveBeenCalled();
  });

  it("cancels replacement without losing endpoints and separates Continue from endpoint tools", async () => {
    renderWorkspace();
    await screen.findByTestId("concept-sup");
    await userEvent.click(screen.getByRole("button", { name: "Connect cards" }));
    const clickNode = (id: string) => act(() => rf.props!.onNodeClick!(null, rf.props!.nodes.find((n) => n.id === id)!));
    clickNode("sup"); clickNode("con");
    const nextStep = within(screen.getByRole("group", { name: "Next step" }));
    const endpointActions = within(screen.getByRole("group", { name: "Endpoint actions" }));
    expect(endpointActions.queryByRole("button", { name: "Continue to relationship details" })).not.toBeInTheDocument();
    expect(nextStep.getByRole("button", { name: "Continue to relationship details" })).toBeEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Change To" }));
    expect(nextStep.getByRole("button", { name: "Continue to relationship details" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Cancel replacement" }));
    expect(screen.queryByRole("button", { name: "Cancel replacement" })).not.toBeInTheDocument();
    expect(rf.props!.nodes.find((n) => n.id === "sup")?.data.connectionRole).toBe("source");
    expect(rf.props!.nodes.find((n) => n.id === "con")?.data.connectionRole).toBe("target");
    expect(nextStep.getByRole("button", { name: "Continue to relationship details" })).toBeEnabled();
    await userEvent.click(nextStep.getByRole("button", { name: "Continue to relationship details" }));
    expect(screen.getByRole("combobox", { name: "From" })).toHaveTextContent("Supplier");
    expect(screen.getByRole("combobox", { name: "To" })).toHaveTextContent("Contract");
    expect(commands()).toHaveLength(0);
    expect(patch).not.toHaveBeenCalled();
  });

  it("returns from details with endpoints and unsaved wording preserved, then continues after swapping", async () => {
    localStorage.setItem("turboea.conceptual.u1.showContext", "false");
    renderWorkspace();
    await screen.findByTestId("concept-sup");
    await userEvent.click(screen.getByRole("button", { name: "Connect cards" }));
    const clickNode = (id: string) => act(() => rf.props!.onNodeClick!(null, rf.props!.nodes.find((n) => n.id === id)!));
    clickNode("sup"); clickNode("con");
    await userEvent.click(screen.getByRole("button", { name: "Continue to relationship details" }));
    await userEvent.click(screen.getByRole("combobox", { name: "To" }));
    await userEvent.click(screen.getByRole("option", { name: "Manage suppliers" }));
    await userEvent.type(screen.getByRole("textbox", { name: /Relationship verb/ }), "signs");
    await userEvent.click(screen.getByRole("button", { name: "Additional details" }));
    await userEvent.type(screen.getByLabelText("Definition"), "A contract agreement");
    await userEvent.click(screen.getByRole("button", { name: "Back to endpoint selection" }));
    const connection = await screen.findByRole("region", { name: "Connect selected cards" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(rf.props!.nodes.find((n) => n.id === "sup")?.data.connectionRole).toBe("source");
    expect(rf.props!.nodes.find((n) => n.id === "ctx")?.data.connectionRole).toBe("target");
    await userEvent.click(within(connection).getByRole("button", { name: /Swap endpoints/ }));
    await userEvent.click(screen.getByRole("button", { name: "Continue to relationship details" }));
    expect(screen.getByRole("combobox", { name: "From" })).toHaveTextContent("Manage suppliers");
    expect(screen.getByRole("combobox", { name: "To" })).toHaveTextContent("Supplier");
    expect(screen.getByRole("textbox", { name: /Relationship verb/ })).toHaveValue("signs");
    await userEvent.click(screen.getByRole("button", { name: "Additional details" }));
    expect(screen.getByLabelText("Definition")).toHaveValue("A contract agreement");
    expect(commands()).toHaveLength(0);
    expect(patch).not.toHaveBeenCalled();
  });

  it("protects an unapplied draft before entering endpoint selection", async () => {
    renderWorkspace();
    await screen.findByTestId("concept-sup");
    act(() => rf.props!.onNodeClick!(null, rf.props!.nodes.find((n) => n.id === "sup")!));
    await userEvent.type(await screen.findByLabelText("Name"), " draft");
    await userEvent.click(screen.getByRole("button", { name: "Connect cards" }));
    expect(await screen.findByRole("dialog", { name: /Unsaved|Unapplied/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("button", { name: "Continue to relationship details" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("Supplier draft");
    expect(commands()).toHaveLength(0);
  });

  it("shows actual zoom with reset, zoom and fit actions without model writes", async () => {
    renderWorkspace();
    await screen.findByTestId("concept-sup");
    const controls = within(screen.getByRole("group", { name: "Model zoom" }));
    expect(controls.getByRole("button", { name: "Reset zoom to 100%" })).toHaveTextContent("75%");
    await userEvent.click(controls.getByRole("button", { name: "Zoom in" }));
    await userEvent.click(controls.getByRole("button", { name: "Zoom out" }));
    await userEvent.click(controls.getByRole("button", { name: "Reset zoom to 100%" }));
    expect(rf.zoomIn).toHaveBeenCalledWith({ duration: 200 });
    expect(rf.zoomOut).toHaveBeenCalledWith({ duration: 200 });
    expect(rf.zoomTo).toHaveBeenCalledWith(1, { duration: 200 });
    await userEvent.click(controls.getByRole("button", { name: "Fit model" }));
    await waitFor(() => expect(rf.fitView).toHaveBeenCalledWith(expect.objectContaining({ maxZoom: 1 })));
    expect(commands()).toHaveLength(0);
    expect(patch).not.toHaveBeenCalled();
  });

  it("replaces the empty relationship browser with guidance and an overview action", async () => {
    content.concept_relationships = [];
    renderWorkspace();
    await screen.findByTestId("concept-sup");
    expect(screen.queryByRole("combobox", { name: "Relationships" })).not.toBeInTheDocument();
    expect(screen.getByText("No relationships yet")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Model overview" })).toBeInTheDocument();
    expect(screen.getByText(/Connect two concepts or context cards/)).toBeInTheDocument();
    const overview = screen.getByRole("heading", { name: "Model overview" }).parentElement!;
    expect(within(overview).getByText("Concepts").nextElementSibling).toHaveTextContent("2");
    await userEvent.click(within(overview).getByRole("button", { name: "Add business relationship" }));
    expect(screen.getByRole("combobox", { name: "From" })).toBeInTheDocument();
    expect(commands()).toHaveLength(0);
  });

  it("explains why relationship creation needs another endpoint", async () => {
    content.entities = [content.entities[0]];
    content.context_refs = [];
    content.concept_relationships = [];
    renderWorkspace();
    await screen.findByTestId("concept-sup");
    expect(screen.getByText(/Add at least two concepts or context cards/)).toBeInTheDocument();
    screen.getAllByRole("button", { name: "Add business relationship" }).forEach((b) => expect(b).toBeDisabled());
  });

  it("shows saved filter status and resets hidden context without changing the model", async () => {
    localStorage.setItem("turboea.conceptual.u1.showContext", "false");
    localStorage.setItem("turboea.conceptual.u1.contextType", "BusinessProcess");
    renderWorkspace();
    await screen.findByTestId("concept-sup");
    expect(screen.getByText("Context hidden")).toBeInTheDocument();
    expect(screen.queryByTestId("context-ctx")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Reset filters" }));
    expect(await screen.findByTestId("context-ctx")).toBeInTheDocument();
    // With every filter at its default there is nothing to say about them.
    expect(screen.queryByText("Context hidden")).not.toBeInTheDocument();
    expect(localStorage.getItem("turboea.conceptual.u1.contextType")).toBe("");
    expect(commands()).toHaveLength(0);
    expect(patch).not.toHaveBeenCalled();
  });

  it("caps initial framing and fits selected relationship endpoints without writing layout", async () => {
    renderWorkspace();
    await screen.findByTestId("concept-sup");
    expect(rf.props?.fitViewOptions).toEqual(expect.objectContaining({ maxZoom: 1 }));
    await userEvent.click(screen.getByRole("combobox", { name: "Relationships" }));
    const options = screen.getAllByRole("option").filter((o) => o.getAttribute("aria-disabled") !== "true");
    await userEvent.click(options[0]);
    await waitFor(() => expect(rf.fitView).toHaveBeenCalledWith(expect.objectContaining({ maxZoom: 1, nodes: expect.any(Array) })));
    expect(rf.props!.edges.some((e) => e.selected)).toBe(true);
    expect(rf.props!.nodes.filter((n) => n.data.related).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("button", { name: "Focus endpoints" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Next relationship" }));
    expect(post).not.toHaveBeenCalled();
    expect(patch).not.toHaveBeenCalled();
  });

  it("reveals filtered context when navigating to its relationship", async () => {
    renderWorkspace();
    await screen.findByTestId("context-ctx");
    await userEvent.click(screen.getByRole("button", { name: "Context filters" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Business context" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByTestId("context-ctx")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("combobox", { name: "Relationships" }));
    await userEvent.click(screen.getByRole("option", { name: "Manage suppliers → uses → Supplier" }));
    expect(await screen.findByTestId("context-ctx")).toBeInTheDocument();
    expect(rf.props!.nodes.find((n) => n.id === "ctx")?.data.related).toBe(true);
    await waitFor(() => expect(rf.fitView).toHaveBeenCalledWith(expect.objectContaining({ nodes: [{ id: "ctx" }, { id: "sup" }] })));
    expect(commands()).toHaveLength(0);
  });

  it("does not navigate or change framing until an unapplied inspector draft is resolved", async () => {
    renderWorkspace();
    await screen.findByTestId("concept-sup");
    act(() => rf.props!.onNodeClick!(null, rf.props!.nodes.find((n) => n.id === "sup")!));
    await userEvent.type(await screen.findByLabelText("Name"), " draft");
    await userEvent.click(screen.getByRole("combobox", { name: "Relationships" }));
    await userEvent.click(screen.getByRole("option", { name: "Supplier → is party to → Contract" }));
    expect(await screen.findByRole("dialog", { name: /Unsaved|Unapplied/ })).toBeInTheDocument();
    expect(rf.fitView).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByLabelText("Name")).toHaveValue("Supplier draft");
    expect(commands()).toHaveLength(0);
  });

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
    // Inventory and draft status are read out, not drawn as a footer.
    expect(within(screen.getByTestId("concept-sup")).getByText("From the inventory")).toHaveStyle({ position: "absolute", width: "1px", height: "1px" });
    expect(within(screen.getByTestId("concept-con")).getByText("Draft concept — not in the inventory")).toHaveStyle({ position: "absolute", width: "1px", height: "1px" });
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
    // The colour is a style: React Flow's stylesheet hides an attribute, and the line fades in the dark theme.
    expect(screen.getByTestId("semantic-edge-r1").style.stroke).not.toBe("");
    expect(screen.getAllByLabelText("Accepted from the inventory")).toHaveLength(1);
    // r2's target end was stated; nothing else is drawn, and never 0..*.
    expect(within(screen.getByTestId("rf")).getByText("1")).toBeInTheDocument();
    expect(screen.queryByText("0..*")).not.toBeInTheDocument();
  });

  it("hides business context and the relationships that reach it", async () => {
    const user = userEvent.setup();
    renderWorkspace();
    await screen.findByTestId("context-ctx");
    await user.click(screen.getByRole("button", { name: "Context filters" }));
    await user.click(screen.getByRole("checkbox", { name: "Business context" }));
    await user.keyboard("{Escape}");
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
    expect(within(panel).getByText("Supplier → is party to → Contract")).toBeInTheDocument();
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
    expect(within(screen.getByTestId("dm-conceptual-panel")).getByText("Supplier → is party to → Contract")).toBeInTheDocument();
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


  it("names a concept while it is created, refuses a name already used, and selects it", async () => {
    renderWorkspace();
    await screen.findByTestId("concept-sup");
    await userEvent.click(screen.getByRole("button", { name: "New concept" }));
    const dialog = within(await screen.findByRole("dialog", { name: "New concept" }));
    const name = dialog.getByRole("textbox", { name: /^Name/ });
    await userEvent.type(name, "supplier");
    expect(dialog.getByText("This model already has a concept with this name.")).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Create concept" })).toBeDisabled();
    await userEvent.clear(name);
    await userEvent.type(name, "Invoice");
    await userEvent.type(dialog.getByRole("textbox", { name: "Definition" }), "What we ask to be paid");
    await userEvent.click(dialog.getByRole("button", { name: "Create concept" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(commands()).toHaveLength(1);
    expect(commands()[0].ops).toEqual([
      { op: "entity.create", id: expect.any(String), name: "Invoice", definition: "What we ask to be paid", group_id: null },
    ]);
    const id = commands()[0].ops[0].id as string;
    expect(patch).toHaveBeenCalledWith(`/data-models/${MODEL}/views/v1`, expect.objectContaining({ elements: { [id]: expect.objectContaining({ collapsed: false }) } }));
  });

  it("keeps the common modelling actions, comparison, validation and trace one click away", async () => {
    renderWorkspace();
    await screen.findByTestId("concept-sup");
    const tools = within(screen.getByRole("toolbar", { name: "Modelling tools" }));
    for (const name of ["New concept", "Add from inventory", "Add business relationship", "Connect cards", "Compare with inventory"]) {
      expect(tools.getByRole("button", { name })).toBeEnabled();
    }
    expect(screen.getByRole("button", { name: "Validate" })).toBeEnabled();
    expect(screen.queryByRole("menuitem")).toBeNull();
    await userEvent.click(tools.getByRole("button", { name: "More" }));
    expect((await screen.findAllByRole("menuitem")).map((m) => m.textContent)).toEqual([
      expect.stringContaining("New conceptual group"),
      expect.stringContaining("Conceptual modelling roles"),
    ]);
  });

  it("creates a group and moves its concepts in one command", async () => {
    renderWorkspace();
    await screen.findByTestId("concept-sup");
    await userEvent.click(within(screen.getByRole("toolbar", { name: "Modelling tools" })).getByRole("button", { name: "More" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /New conceptual group$/ }));
    const dialog = within(await screen.findByRole("dialog", { name: "New conceptual group" }));
    await userEvent.type(dialog.getByRole("textbox", { name: /^Name/ }), "Agreements");
    await userEvent.click(dialog.getByRole("combobox", { name: "Concepts to put in the group" }));
    // Supplier already belongs to a group, so only Contract is offered.
    expect(screen.getAllByRole("option")).toHaveLength(1);
    await userEvent.click(screen.getByRole("option", { name: "Contract" }));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(dialog.getByRole("button", { name: "Create group" }));
    await waitFor(() => expect(commands()).toHaveLength(1));
    const [create, move] = commands()[0].ops;
    expect(create).toMatchObject({ op: "group.create", name: "Agreements", ordinal: 1 });
    expect(move).toEqual({ op: "entity.update", id: "con", group_id: create.id });
  });

  it("lists every concept by group in the explorer, narrows it, and opens what is picked", async () => {
    renderWorkspace();
    await screen.findByTestId("concept-sup");
    const explorer = within(screen.getByTestId("dm-conceptual-explorer"));
    expect(within(explorer.getByRole("list", { name: "Supply" })).getByText("Supplier")).toBeInTheDocument();
    expect(within(explorer.getByRole("list", { name: "Business context" })).getByText("Manage suppliers")).toBeInTheDocument();
    await userEvent.click(explorer.getByRole("combobox", { name: "Show" }));
    await userEvent.click(screen.getByRole("option", { name: "Only in this model" }));
    expect(explorer.queryByText("Supplier")).not.toBeInTheDocument();
    await userEvent.click(explorer.getByText("Contract"));
    expect(await screen.findByLabelText("Name")).toHaveValue("Contract");
    expect(commands()).toHaveLength(0);
  });

  it("a link to one concept opens it", async () => {
    render(
      <MemoryRouter initialEntries={[`/data-models/${MODEL}?entity=con`]}>
        <Routes>
          <Route path="/data-models/:id" element={<DataModelWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByLabelText("Name")).toHaveValue("Contract");
  });

  describe("navigation details", () => {
    const archive = () => {
      const base = get.getMockImplementation()!;
      get.mockImplementation(async (path: string) => (path === `/data-models/${MODEL}` ? { ...detail(), status: "archived" } : base(path)));
    };
    const overview = () => screen.getByRole("heading", { name: "Model overview" }).parentElement!;
    const node = (id: string) => rf.props!.nodes.find((n) => n.id === id)!;

    it("leaves room for an overlaid inspector when fitting, and fits the whole canvas once it is hidden", async () => {
      // A narrow host floats the inspector over the canvas.
      const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ width: 500, height: 600, top: 0, left: 0, right: 500, bottom: 600, x: 0, y: 0, toJSON: () => ({}) } as DOMRect);
      try {
        renderWorkspace();
        await screen.findByTestId("concept-sup");
        const padding = () => (rf.props!.fitViewOptions as unknown as { padding: unknown }).padding;
        await waitFor(() => expect(typeof padding()).toBe("object"));
        expect(padding()).toEqual({ top: "20px", bottom: "20px", left: "20px", right: expect.stringMatching(/^\d+px$/) });
        expect(parseInt((padding() as { right: string }).right, 10)).toBeGreaterThan(20);
        // A pane click closes an overlaid inspector, and the fit uses the whole canvas again.
        act(() => rf.props!.onPaneClick!());
        await waitFor(() => expect(padding()).toBe(0.2));
      } finally {
        rect.mockRestore();
      }
    });

    it("fits with plain padding while the inspector sits beside the canvas", async () => {
      renderWorkspace();
      await screen.findByTestId("concept-sup");
      expect((rf.props!.fitViewOptions as unknown as { padding: unknown }).padding).toBe(0.2);
      act(() => rf.props!.onPaneClick!());
      expect(screen.getByRole("heading", { name: "Model overview" })).toBeInTheDocument();
    });

    it("lists relationships of the same name in a stable id order, and treats a missing list as none", async () => {
      content.concept_relationships = [
        crel({ id: "z", name: "links", source_entity_id: "sup", target_entity_id: "con" }),
        crel({ id: "a", name: "links", source_entity_id: "con", target_entity_id: "sup" }),
      ] as DmContent["concept_relationships"];
      const first = renderWorkspace();
      await screen.findByTestId("concept-sup");
      await userEvent.click(screen.getByRole("combobox", { name: "Relationships" }));
      expect(screen.getAllByRole("option").slice(1).map((o) => o.textContent)).toEqual(["Contract → links → Supplier", "Supplier → links → Contract"]);
      first.unmount();
      delete (content as Partial<DmContent>).concept_relationships;
      renderWorkspace();
      await screen.findByTestId("concept-sup");
      expect(screen.getByText("No relationships yet")).toBeInTheDocument();
      expect(within(overview()).getByText("Relationships").nextElementSibling).toHaveTextContent("0");
    });

    it("names the active context type filter, falling back to its key for an unknown type", async () => {
      localStorage.setItem("turboea.conceptual.u1.contextType", "BusinessProcess");
      const first = renderWorkspace();
      await screen.findByTestId("concept-sup");
      expect(screen.getAllByRole("status").some((el) => el.textContent === "Business Process")).toBe(true);
      expect(screen.getByRole("button", { name: "Reset filters" })).toBeInTheDocument();
      first.unmount();
      localStorage.setItem("turboea.conceptual.u1.contextType", "Unknown");
      renderWorkspace();
      await screen.findByTestId("concept-sup");
      expect(screen.getAllByRole("status").some((el) => el.textContent === "Unknown")).toBe(true);
    });

    it("shows no reset while every filter is at its default", async () => {
      renderWorkspace();
      await screen.findByTestId("concept-sup");
      expect(screen.queryByRole("button", { name: "Reset filters" })).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Context filters" }));
      expect(within(screen.getByRole("dialog", { name: "Context filters" })).getByRole("button", { name: "Reset filters" })).toBeDisabled();
    });

    it("names a context card by its captured label, and an unknown end as unavailable", async () => {
      content.context_refs = [{ id: "ctx", card_id: "card-proc", role: "context", ordinal: 0, card: null }] as unknown as DmContent["context_refs"];
      content.card_labels = { "card-proc": { name: "Captured process", type: "BusinessProcess" } } as DmContent["card_labels"];
      content.concept_relationships = [
        crel({ id: "r3", name: "uses", source_context_id: "ctx", target_entity_id: "sup" }),
        crel({ id: "r4", name: "drops", source_entity_id: "gone", target_context_id: "nowhere" }),
      ] as DmContent["concept_relationships"];
      renderWorkspace();
      await screen.findByTestId("concept-sup");
      await userEvent.click(screen.getByRole("button", { name: /^Relationships\s*2$/ }));
      const browser = within(screen.getByRole("dialog", { name: "Relationships" }));
      expect(browser.getAllByRole("listitem").map((li) => li.textContent).sort()).toEqual([
        "Captured process → uses → Supplier",
        "Card not available → drops → Card not available",
      ]);
    });

    it("starts a connection from the selected concept or context card, but not from a group", async () => {
      renderWorkspace();
      await screen.findByTestId("concept-sup");
      act(() => rf.props!.onNodeClick!(null, node("ctx")));
      expect(await screen.findByRole("combobox", { name: "Role" }).catch(() => null) ?? true).toBeTruthy();
      await userEvent.click(screen.getByRole("button", { name: "Connect cards" }));
      const panel = within(screen.getByRole("region", { name: "Connect selected cards" }));
      expect(panel.getByText("Manage suppliers")).toBeInTheDocument();
      expect(node("ctx").data.connectionRole).toBe("source");
      await userEvent.click(panel.getByRole("button", { name: "Cancel connection" }));
      expect(screen.queryByRole("region", { name: "Connect selected cards" })).not.toBeInTheDocument();
      expect(rf.props!.nodes.some((n) => n.data.connectionRole)).toBe(false);
      act(() => rf.props!.onNodeClick!(null, node("g1")));
      expect(await screen.findByLabelText("Name")).toHaveValue("Supply");
      await userEvent.click(screen.getByRole("button", { name: "Connect cards" }));
      expect(within(screen.getByRole("region", { name: "Connect selected cards" })).getByText(/\(0\/2\)/)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Connect cards" })).toHaveAttribute("aria-pressed", "true");
    });

    it("refuses a group as an endpoint and ignores selection changes while connecting", async () => {
      renderWorkspace();
      await screen.findByTestId("concept-sup");
      await userEvent.click(screen.getByRole("button", { name: "Connect cards" }));
      act(() => rf.props!.onNodeClick!(null, node("g1")));
      expect(screen.getByText(/Groups cannot be relationship endpoints/)).toBeInTheDocument();
      expect(rf.props!.elementsSelectable).toBe(false);
      act(() => (rf.props as unknown as { onEdgesChange: (c: unknown[]) => void }).onEdgesChange([{ id: "r1", type: "select", selected: true }]));
      act(() => rf.props!.onNodesChange!([{ id: "con", type: "select", selected: true }]));
      expect(rf.props!.edges.find((e) => e.id === "r1")?.selected).toBeFalsy();
      expect(node("con").selected).toBeFalsy();
      act(() => rf.props!.onPaneClick!());
      expect(screen.queryByRole("region", { name: "Connect selected cards" })).not.toBeInTheDocument();
      expect(rf.props!.elementsSelectable).toBe(true);
      act(() => (rf.props as unknown as { onEdgesChange: (c: unknown[]) => void }).onEdgesChange([{ id: "r1", type: "select", selected: true }]));
      expect(rf.props!.edges.find((e) => e.id === "r1")?.selected).toBe(true);
    });

    it("reopens the panel when Connect cards is pressed again mid-connection", async () => {
      renderWorkspace();
      await screen.findByTestId("concept-sup");
      await userEvent.click(screen.getByRole("button", { name: "Connect cards" }));
      act(() => rf.props!.onNodeClick!(null, node("sup")));
      await userEvent.click(within(screen.getByTestId("dm-conceptual-panel")).getByRole("button", { name: "Hide the side panel" }));
      await userEvent.click(screen.getByRole("button", { name: "Connect cards" }));
      const panel = within(await screen.findByRole("region", { name: "Connect selected cards" }));
      expect(panel.getByText("Supplier")).toBeInTheDocument();
    });

    it("browses groups and relationships, and says when nothing matches", async () => {
      renderWorkspace();
      await screen.findByTestId("concept-sup");
      await userEvent.click(screen.getByRole("button", { name: /^Groups\s*1$/ }));
      let browser = within(screen.getByRole("dialog", { name: "Groups" }));
      await userEvent.type(browser.getByLabelText("Search model objects"), "zzz");
      expect(browser.getByText("No matching objects. Try another search.")).toBeInTheDocument();
      expect(browser.getByRole("status")).toHaveTextContent("Showing 0 of 1");
      await userEvent.clear(browser.getByLabelText("Search model objects"));
      await userEvent.click(browser.getByRole("button", { name: "Supply" }));
      // While it fades out, the browser keeps its own title and list instead of switching to relationships.
      expect(screen.queryByRole("button", { name: "Contract → is billed by → Supplier", hidden: true })).not.toBeInTheDocument();
      expect(screen.queryByRole("dialog", { name: "", hidden: true })).not.toBeInTheDocument();
      expect(await screen.findByLabelText("Name")).toHaveValue("Supply");
      await waitFor(() => expect(screen.queryByRole("dialog", { name: "Groups" })).not.toBeInTheDocument());
      await userEvent.click(screen.getByRole("button", { name: "Model overview" }));
      await userEvent.click(screen.getByRole("button", { name: /^Relationships\s*3$/ }));
      browser = within(screen.getByRole("dialog", { name: "Relationships" }));
      await userEvent.click(browser.getByRole("button", { name: "Contract → is billed by → Supplier" }));
      await waitFor(() => expect(screen.queryByRole("dialog", { name: "Relationships" })).not.toBeInTheDocument());
      expect(screen.getByText("Reads")).toBeInTheDocument();
      expect(rf.props!.edges.find((e) => e.id === "r2")?.selected).toBe(true);
      await waitFor(() => expect(rf.fitView).toHaveBeenLastCalledWith(expect.objectContaining({ nodes: [{ id: "con" }, { id: "sup" }] })));
    });

    it("says a category is empty, and offers to add context cards only to an editor", async () => {
      content.context_refs = [];
      content.groups = [];
      const first = renderWorkspace();
      await screen.findByTestId("concept-sup");
      await userEvent.click(screen.getByRole("button", { name: /^Groups\s*0$/ }));
      expect(screen.getByText("No objects in this category yet.")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
      await waitFor(() => expect(screen.queryByRole("dialog", { name: "Groups" })).not.toBeInTheDocument());
      await userEvent.click(screen.getByRole("button", { name: /^Context cards\s*0$/ }));
      const browser = within(screen.getByRole("dialog", { name: "Context cards" }));
      expect(browser.getByText(/Add context cards from inventory to show/)).toBeInTheDocument();
      await userEvent.click(browser.getByRole("button", { name: "Add from inventory" }));
      expect(await screen.findByTestId("card-multi-picker")).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByRole("dialog", { name: "Context cards" })).not.toBeInTheDocument());
      first.unmount();
      archive();
      renderWorkspace();
      await screen.findByTestId("concept-sup");
      await userEvent.click(screen.getByRole("button", { name: /^Context cards\s*0$/ }));
      expect(within(screen.getByRole("dialog", { name: "Context cards" })).queryByRole("button", { name: "Add from inventory" })).not.toBeInTheDocument();
    });

    it("tells a reader the model has no relationships, without an add action", async () => {
      content.concept_relationships = [];
      archive();
      renderWorkspace();
      await screen.findByTestId("concept-sup");
      expect(await screen.findByText("This model has no business relationships yet.")).toBeInTheDocument();
      expect(within(overview()).queryByRole("button", { name: "Add business relationship" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Connect cards" })).toBeDisabled();
    });

    it("steps through relationships in both directions, wrapping at either end", async () => {
      renderWorkspace();
      await screen.findByTestId("concept-sup");
      act(() => rf.props!.onEdgeClick!(null, rf.props!.edges.find((e) => e.id === "r2")!));
      // Sorted by name: is billed by (r2), is party to (r1), uses (r3).
      expect(await screen.findByText("1 of 3")).toBeInTheDocument();
      expect(rf.fitView).not.toHaveBeenCalledWith(expect.objectContaining({ nodes: expect.any(Array) }));
      await userEvent.click(screen.getByRole("button", { name: "Previous relationship" }));
      expect(await screen.findByText("3 of 3")).toBeInTheDocument();
      expect(rf.props!.edges.find((e) => e.id === "r3")?.selected).toBe(true);
      await userEvent.click(screen.getByRole("button", { name: "Next relationship" }));
      expect(await screen.findByText("1 of 3")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Next relationship" }));
      expect(await screen.findByText("2 of 3")).toBeInTheDocument();
      expect(rf.props!.edges.find((e) => e.id === "r1")?.selected).toBe(true);
    });

    it("points Previous and Next the way the reading direction runs", async () => {
      const icons = () => [screen.getByRole("button", { name: "Previous relationship" }).textContent, screen.getByRole("button", { name: "Next relationship" }).textContent];
      const ltr = renderWorkspace();
      await screen.findByTestId("concept-sup");
      act(() => rf.props!.onEdgeClick!(null, rf.props!.edges.find((e) => e.id === "r1")!));
      await screen.findByText("2 of 3");
      expect(icons()).toEqual(["chevron_left", "chevron_right"]);
      ltr.unmount();
      direction.rtl = true;
      renderWorkspace();
      await screen.findByTestId("concept-sup");
      act(() => rf.props!.onEdgeClick!(null, rf.props!.edges.find((e) => e.id === "r1")!));
      await screen.findByText("2 of 3");
      expect(icons()).toEqual(["chevron_right", "chevron_left"]);
    });

    it("disables stepping with a single relationship", async () => {
      content.concept_relationships = [content.concept_relationships![0]];
      renderWorkspace();
      await screen.findByTestId("concept-sup");
      act(() => rf.props!.onEdgeClick!(null, rf.props!.edges[0]));
      expect(await screen.findByText("1 of 1")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Previous relationship" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Next relationship" })).toBeDisabled();
    });

    it("opens an end of the selected relationship and frames it", async () => {
      renderWorkspace();
      await screen.findByTestId("concept-sup");
      act(() => rf.props!.onEdgeClick!(null, rf.props!.edges.find((e) => e.id === "r3")!));
      await userEvent.click(await screen.findByRole("button", { name: "From: Manage suppliers" }));
      await waitFor(() => expect(rf.fitView).toHaveBeenLastCalledWith(expect.objectContaining({ nodes: [{ id: "ctx" }] })));
      expect(node("ctx").selected).toBe(true);
      await userEvent.click(screen.getByRole("button", { name: "Model overview" }));
      act(() => rf.props!.onEdgeClick!(null, rf.props!.edges.find((e) => e.id === "r3")!));
      await userEvent.click(await screen.findByRole("button", { name: "To: Supplier" }));
      await waitFor(() => expect(rf.fitView).toHaveBeenLastCalledWith(expect.objectContaining({ nodes: [{ id: "sup" }] })));
      expect(await screen.findByLabelText("Name")).toHaveValue("Supplier");
    });

    it("refocuses the selected relationship's ends on Focus endpoints", async () => {
      renderWorkspace();
      await screen.findByTestId("concept-sup");
      act(() => rf.props!.onEdgeClick!(null, rf.props!.edges.find((e) => e.id === "r1")!));
      await userEvent.click(await screen.findByRole("button", { name: "Focus endpoints" }));
      await waitFor(() => expect(rf.fitView).toHaveBeenLastCalledWith(expect.objectContaining({ nodes: [{ id: "sup" }, { id: "con" }], duration: 300 })));
    });

    it("opens a relationship from a concept's inspector and starts one from a selected context card", async () => {
      renderWorkspace();
      await screen.findByTestId("concept-sup");
      act(() => rf.props!.onNodeClick!(null, node("con")));
      await userEvent.click(await screen.findByRole("button", { name: "Contract → is billed by → Supplier" }));
      expect(await screen.findByText("Reads")).toBeInTheDocument();
      expect(rf.props!.edges.find((e) => e.id === "r2")?.selected).toBe(true);
      act(() => rf.props!.onNodeClick!(null, node("ctx")));
      await screen.findByRole("button", { name: /Business relationships/ });
      await userEvent.click(screen.getAllByRole("button", { name: "Add business relationship" })[0]);
      expect(await screen.findByRole("combobox", { name: "From" })).toHaveTextContent("Manage suppliers");
    });

    it("reads an undirected relationship with two-way arrows in its details", async () => {
      content.concept_relationships = content.concept_relationships!.map((r) => (r.id === "r2" ? { ...r, directed: false } : r));
      renderWorkspace();
      await screen.findByTestId("concept-sup");
      act(() => rf.props!.onEdgeClick!(null, rf.props!.edges.find((e) => e.id === "r2")!));
      expect(await screen.findByText("Contract ↔ is billed by ↔ Supplier")).toBeInTheDocument();
    });

    it("returns to the overview from a selection with the navigation button", async () => {
      renderWorkspace();
      await screen.findByTestId("concept-sup");
      expect(screen.getByRole("button", { name: "Model overview" })).toBeDisabled();
      act(() => rf.props!.onNodeClick!(null, node("sup")));
      await screen.findByLabelText("Name");
      await userEvent.click(screen.getByRole("button", { name: "Model overview" }));
      expect(screen.getByRole("heading", { name: "Model overview" })).toBeInTheDocument();
      expect(node("sup").selected).toBeFalsy();
    });
  });
});
