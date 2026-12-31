/**
 * The Level 1 workspace (plan §5.2, WP-B3): concepts, business context and
 * groups on one canvas, with the relationships the architect saved (G1-1).
 *
 * Adding from the inventory opens the shared card picker, then the discovery
 * preview; what the architect keeps is ONE command, so one Undo takes it back.
 * Layout goes to the view, never into semantics. No key, attribute or FK tool
 * exists here — a conceptual model has none.
 *
 * WP-D adds explicit semantic editing, inventory comparison and local groups;
 * every accepted edit uses the shared command/undo session.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Divider from "@mui/material/Divider";
import FormControlLabel from "@mui/material/FormControlLabel";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Popover from "@mui/material/Popover";
import Tooltip from "@mui/material/Tooltip";
import { useTheme } from "@mui/material/styles";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
import { useUnsavedChangesGuard } from "@/hooks/useUnsavedChangesGuard";
import WorkspaceSidePanel from "../catalog/WorkspaceSidePanel";
import { catalogLayout } from "../catalog/catalogLayout";
import { useElementWidth } from "../useElementWidth";
import { parseEnd, type RelationshipForm } from "./relationshipForm";
import ConceptRelationshipDialog from "./ConceptRelationshipDialog";
import ConceptualInspector from "./ConceptualInspector";
import InventoryComparisonPanel from "./InventoryComparisonPanel";
import { NewConceptDialog, NewGroupDialog, type NewConcept, type NewGroup } from "./NewElementDialogs";
import RegisterConceptDialog from "./RegisterConceptDialog";
import CanvasControls from "../workspace/CanvasControls";
import ModelExplorer, { type ExplorerSection } from "../workspace/ModelExplorer";
import { useCanvasPrefs } from "../workspace/useCanvasPrefs";
import { ENTITY_PARAM } from "../elementLink";
import { START_FROM_INVENTORY, START_PARAM } from "../startParam";
import Typography from "@mui/material/Typography";
import { useEdgesState, useNodesState, useReactFlow, type FitViewOptions, type Edge, type EdgeTypes, type Node, type NodeTypes } from "@xyflow/react";
import CardMultiPicker from "@/components/CardMultiPicker";
import MaterialSymbol from "@/components/MaterialSymbol";
import LinkifiedText from "@/components/LinkifiedText";
import { hasTypePermission } from "@/components/RequirePermission";
import { compareByRank, searchRank } from "@/lib/searchRank";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useAuthContext } from "@/hooks/AuthContext";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useRelationLabel, useTypeLabel } from "@/hooks/useResolveLabel";
import type { DmContent, DmFindingObject, DmRoles } from "@/types";
import ErdCanvas from "../ErdCanvas";
import { placeBeside, type Rect } from "../erdLayout";
import WorkspaceFrame, { ToolbarDivider, ToolButton, WorkspaceGate } from "../workspace/WorkspaceFrame";
import { sessionReady, type ModelSession } from "../workspace/useModelSession";
import { ConceptNode, ContextNode, GroupNode } from "./ConceptualNodes";
import {
  CONCEPT_HEIGHT,
  CONCEPT_WIDTH,
  CONTEXT_HEIGHT,
  CONTEXT_WIDTH,
  COLUMN_GAP,
  ROW_GAP,
  projectConceptual,
  type ConceptualNode,
  type SemanticEdgeData,
} from "./conceptualProjection";
import DiscoveryPreviewDialog from "./DiscoveryPreviewDialog";
import type { DiscoveryPlan } from "./discoveryOps";
import SemanticEdge from "./SemanticEdge";
import { conceptualLayout } from "./conceptualLayout";
import { placeEdgeLabels } from "./edgeLabels";
import { useIsRtl } from "@/hooks/useIsRtl";

const NODE_TYPES: NodeTypes = { dmConcept: ConceptNode, dmContext: ContextNode, dmGroup: GroupNode };
const EDGE_TYPES: EdgeTypes = { dmSemantic: SemanticEdge };

type Selected = { kind: "concept" | "context" | "group" | "relationship"; id: string } | null;

const conceptSize = { width: CONCEPT_WIDTH, height: CONCEPT_HEIGHT };
const contextSize = { width: CONTEXT_WIDTH, height: CONTEXT_HEIGHT };
/** Between new boxes, so the name of a relationship fits. */
const boxGap = { x: COLUMN_GAP, y: ROW_GAP };

export default function ConceptualWorkspaceBody({ session }: { session: ModelSession }) {
  const { t } = useTranslation("diagrams");
  const { types } = useMetamodel();
  const theme = useTheme();
  const isRtl = useIsRtl();
  const { user } = useAuthContext();
  const prefsKey = `turboea.conceptual.${user?.id ?? "anonymous"}`;
  const typeLabel = useTypeLabel();
  const { modelId, content, view, canEdit, canLayout, readOnly, run, patchView } = session;
  const flow = useReactFlow();
  const navigate = useNavigate();
  /** A link to one concept (``?entity=``), and the import a new model starts with; both read once. */
  const [params, setParams] = useSearchParams();
  const [selected, setSelected] = useState<Selected>(() => {
    const id = params.get(ENTITY_PARAM);
    return id ? { kind: "concept", id } : null;
  });
  const [naming, setNaming] = useState<"concept" | "group" | null>(null);
  const [registering, setRegistering] = useState<string | null>(null);
  const [browseKind, setBrowseKind] = useState<"concepts" | "contextCards" | "relationships" | "groups" | null>(null);
  // What the browser lists; kept while it closes so its content does not switch under the fade.
  const [browseShown, setBrowseShown] = useState<NonNullable<typeof browseKind>>("concepts");
  const [browseSearch, setBrowseSearch] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [connectIds, setConnectIds] = useState<[string | null, string | null]>([null, null]);
  const [replacementSide, setReplacementSide] = useState<0 | 1 | null>(null);
  const [connectionNotice, setConnectionNotice] = useState<"limit" | "duplicate" | "group" | null>(null);
  const [relationshipEnds, setRelationshipEnds] = useState<string[]>([]);
  const [relationshipDraft, setRelationshipDraft] = useState<RelationshipForm | null>(null);
  const [dirty, setDirty] = useState(false);
  const editorRef = useRef<{ save: () => Promise<boolean>; discard: () => void } | null>(null);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  const [resolving, setResolving] = useState(false);
  const [filterAnchor, setFilterAnchor] = useState<HTMLElement | null>(null);
  const [moreAnchor, setMoreAnchor] = useState<HTMLElement | null>(null);
  useUnsavedChangesGuard(dirty, t("dataModels.editing.leaveConfirm"));
  const requestAction = (action: () => void) => {
    if (dirty) setPendingAction(() => action);
    else action();
  };
  const select = (next: Selected) => {
    if (next?.id === selected?.id && next?.kind === selected?.kind) { setPanelOpen(true); return; }
    requestAction(() => { setSelected(next); setConnecting(false); setConnectIds([null, null]); setPanelOpen(true); });
  };
  const resolveEdits = async (apply: boolean) => {
    setResolving(true);
    try {
      if (apply) {
        if (!await editorRef.current?.save()) return;
      } else editorRef.current?.discard();
      setDirty(false);
      const action = pendingAction;
      setPendingAction(null);
      action?.();
    } finally { setResolving(false); }
  };
  const [showContext, setShowContext] = useState(() => {
    try { return localStorage.getItem(`${prefsKey}.showContext`) !== "false"; } catch { return true; }
  });
  const [panelOpen, setPanelOpen] = useState(true);
  const [relationshipEdit, setRelationshipEdit] = useState<string | null | undefined>(undefined);
  const [comparing, setComparing] = useState(false);
  const [contextType, setContextType] = useState(() => {
    try { return localStorage.getItem(`${prefsKey}.contextType`) ?? ""; } catch { return ""; }
  });
  useEffect(() => {
    try { localStorage.setItem(`${prefsKey}.showContext`, String(showContext)); localStorage.setItem(`${prefsKey}.contextType`, contextType); } catch { /* View preferences still work without storage. */ }
  }, [showContext, contextType, prefsKey]);
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const width = useElementWidth(host);
  const [panelWidth, setPanelWidth] = useState<number | null>(null);
  const [explorerOpen, setExplorerOpen] = useState(true);
  const [explorerWidth, setExplorerWidth] = useState<number | null>(null);
  const layout = catalogLayout(width, { catalog: explorerWidth, inspector: panelWidth }, { catalog: explorerOpen, inspector: panelOpen });
  // Where the panels would cover the canvas, the explorer starts folded; opening it is one click.
  const explorerFloats = layout.catalog.mode === "overlay";
  useEffect(() => { if (explorerFloats) setExplorerOpen(false); }, [explorerFloats]);
  const [picking, setPicking] = useState(() => params.get(START_PARAM) === START_FROM_INVENTORY);
  useEffect(() => {
    if (!params.has(START_PARAM) && !params.has(ENTITY_PARAM)) return;
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete(START_PARAM);
      next.delete(ENTITY_PARAM);
      return next;
    }, { replace: true });
  }, [params, setParams]);
  const [discoverIds, setDiscoverIds] = useState<string[] | null>(null);
  useEffect(() => {
    const data = content.data;
    if (!data || !selected || content.loading || session.syncing || session.busy) return;
    const rows = selected.kind === "concept" ? data.entities
      : selected.kind === "context" ? data.context_refs ?? []
      : selected.kind === "group" ? data.groups ?? [] : data.concept_relationships ?? [];
    if (!rows.some((row) => row.id === selected.id)) setSelected(null);
  }, [content.data, content.loading, session.syncing, session.busy, selected]);
  const roles = useApiQuery<DmRoles>("/data-models/roles");
  const pickTypes = useMemo(
    () => (roles.data ? [...roles.data.concept_types, ...roles.data.context_types] : []),
    [roles.data],
  );

  const projection = useMemo(
    () =>
      content.data && view
        ? projectConceptual(content.data, view, { showContext, contextType, selectedId: selected?.id ?? null })
        : null,
    [content.data, view, showContext, contextType, selected],
  );
  const [nodes, setNodes, onNodesChange] = useNodesState<ConceptualNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge<SemanticEdgeData>>([]);
  useEffect(() => {
    if (!projection) return;
    const ids = connectIds.map((id) => projection.nodes.some((node) => node.id === id && node.type !== "dmGroup") ? id : null);
    setNodes(projection.nodes.map((node) => connecting ? { ...node, selected: ids.includes(node.id), data: { ...node.data, connectionRole: ids.indexOf(node.id) === 0 ? "source" : ids.indexOf(node.id) === 1 ? "target" : undefined } } as ConceptualNode : node));
    setEdges(projection.edges);
  }, [projection, connecting, connectIds, setNodes, setEdges]);
  // From the nodes on the canvas, not the saved ones: names make room while a card is dragged.
  const placedEdges = useMemo(() => placeEdgeLabels(nodes, edges), [nodes, edges]);

  const canvasRef = useRef<HTMLDivElement>(null);
  const canvasPrefs = useCanvasPrefs(projection?.nodes.length ?? 0, Math.max(0, width - layout.inspector.width - layout.catalog.width));
  const fitOptions = useMemo<FitViewOptions>(() => ({
    maxZoom: 1,
    padding: layout.inspector.mode === "overlay" && panelOpen
      ? { top: "20px", bottom: "20px", left: theme.direction === "rtl" ? `${layout.inspector.width + 20}px` : "20px", right: theme.direction === "rtl" ? "20px" : `${layout.inspector.width + 20}px` }
      : 0.2,
  }), [layout.inspector.mode, layout.inspector.width, panelOpen, theme.direction]);
  const fitOptionsRef = useRef(fitOptions);
  fitOptionsRef.current = fitOptions;
  const focusTimer = useRef<number | null>(null);
  useEffect(() => () => { if (focusTimer.current !== null) window.clearTimeout(focusTimer.current); }, []);
  const fitSoon = useCallback((ids?: string[]) => {
    if (focusTimer.current !== null) window.clearTimeout(focusTimer.current);
    focusTimer.current = window.setTimeout(() => void flow.fitView({ ...fitOptionsRef.current, duration: 300, ...(ids ? { nodes: ids.map((id) => ({ id })) } : {}) }), 60);
  }, [flow]);
  const navigateRelationship = (id: string, focus = true) => requestAction(() => {
    const relationship = content.data?.concept_relationships?.find((r) => r.id === id);
    if (!relationship) return;
    const ids = [...new Set([relationship.source_entity_id, relationship.source_context_id, relationship.target_entity_id, relationship.target_context_id].filter((v): v is string => !!v))];
    if (relationship.source_context_id || relationship.target_context_id) { setShowContext(true); setContextType(""); }
    setConnecting(false); setConnectIds([null, null]);
    setSelected({ kind: "relationship", id });
    setPanelOpen(true);
    if (focus) fitSoon(ids);
  });

  /** Every concept and context card placed on the view, as a rectangle. */
  const placedRects = useCallback((): Rect[] => {
    const data = content.data;
    if (!data || !view) return [];
    const contexts = new Set((data.context_refs ?? []).map((c) => c.id));
    return Object.entries(view.elements)
      .filter(([id]) => contexts.has(id) || data.entities.some((e) => e.id === id))
      .map(([id, el]) => ({ x: el.x, y: el.y, ...(contexts.has(id) ? contextSize : conceptSize) }));
  }, [content.data, view]);

  const viewCentre = useCallback(() => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const c = rect ? flow.screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 3 }) : { x: 0, y: 0 };
    return { x: Math.round(c.x - CONCEPT_WIDTH / 2), y: Math.round(c.y) };
  }, [flow]);

  const addConcept = async (concept: NewConcept) => {
    const id = crypto.randomUUID();
    const res = await run([{ op: "entity.create", id, ...concept }]);
    if (!res) return false;
    const [spot] = placeBeside(placedRects(), [conceptSize], viewCentre(), boxGap);
    await patchView({ [id]: { ...spot, collapsed: false } });
    setSelected({ kind: "concept", id });
    setPanelOpen(true);
    return true;
  };

  /** The group and the concepts that move into it, as one command. */
  const addGroup = async ({ name, members }: NewGroup) => {
    const id = crypto.randomUUID();
    const res = await run([
      { op: "group.create", id, name, ordinal: content.data?.groups?.length ?? 0 },
      ...members.map((member) => ({ op: "entity.update", id: member, group_id: id })),
    ]);
    if (!res) return false;
    setSelected({ kind: "group", id });
    setPanelOpen(true);
    return true;
  };

  /** One command for everything kept in the preview, then place the new boxes beside the old. */
  const applyDiscovery = async (plan: DiscoveryPlan) => {
    const res = await run(plan.ops);
    if (!res) return false;
    const ids = [...plan.entityIds, ...plan.contextIds];
    const sizes = [...plan.entityIds.map(() => conceptSize), ...plan.contextIds.map(() => contextSize)];
    const spots = placeBeside(placedRects(), sizes, viewCentre(), boxGap);
    if (ids.length) await patchView(Object.fromEntries(ids.map((id, i) => [id, { ...spots[i], collapsed: false }])));
    fitSoon();
    return true;
  };

  /** Re-arrange every concept and context card so none overlaps. Layout only. */
  const autoArrange = async () => {
    const data = content.data;
    if (!data) return;
    await patchView(conceptualLayout(data, showContext, contextType));
    fitSoon();
  };

  const onNodeDragStop = (_: unknown, node: Node) => {
    if (!canLayout) return;
    if (node.type === "dmGroup") {
      const original = projection?.nodes.find((n) => n.id === node.id);
      if (!original) return;
      const dx = node.position.x - original.position.x;
      const dy = node.position.y - original.position.y;
      const members = (content.data?.entities ?? []).filter((e) => e.group_id === node.id);
      const positions = members.map((e) => projection?.nodes.find((n) => n.id === e.id)).filter((n) => !!n);
      void patchView(Object.fromEntries(positions.length ? positions.map((n) => [n.id, { x: Math.round(n.position.x + dx), y: Math.round(n.position.y + dy), collapsed: false }]) : [[node.id, { x: Math.round(node.position.x), y: Math.round(node.position.y), collapsed: false }]]));
      return;
    }
    if (node.type !== "dmConcept" && node.type !== "dmContext") return;
    void patchView({ [node.id]: { x: Math.round(node.position.x), y: Math.round(node.position.y), collapsed: false } });
  };

  const remove = async () => {
    if (!selected) return;
    const op =
      selected.kind === "concept"
        ? { op: "entity.delete", id: selected.id, cascade: true }
        : selected.kind === "context"
          ? { op: "context.delete", id: selected.id, cascade: true }
          : selected.kind === "group"
            ? { op: "group.delete", id: selected.id }
            : { op: "concept_relationship.delete", id: selected.id };
    if (await run([op])) setSelected(null);
  };

  if (!sessionReady(session)) return <WorkspaceGate session={session} />;
  const data = content.data!;
  const relationshipOptions = [...(data.concept_relationships ?? [])].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const activeRelationship = selected?.kind === "relationship" ? relationshipOptions.find((r) => r.id === selected.id) : undefined;
  const hasContext = !!data.context_refs?.length;
  const filtersActive = !showContext || !!contextType;
  const filterStatus = !hasContext ? t("dataModels.conceptualNav.noContext") : !showContext ? t("dataModels.conceptualNav.contextHidden") : contextType ? (types.find((ct) => ct.key === contextType) ? typeLabel(types.find((ct) => ct.key === contextType)!) : contextType) : t("dataModels.conceptual.allContext");
  const resetFilters = () => { setShowContext(true); setContextType(""); };
  const canCreateRelationship = !readOnly && data.entities.length + (data.context_refs?.length ?? 0) >= 2;
  const relationshipIndex = relationshipOptions.findIndex((r) => r.id === activeRelationship?.id);
  const endLabel = (entityId: string | null, contextId: string | null) => {
    if (entityId) return data.entities.find((e) => e.id === entityId)?.name ?? t("dataModels.conceptual.unavailableCard");
    const context = data.context_refs?.find((c) => c.id === contextId);
    return context?.card?.name ?? (context ? data.card_labels?.[context.card_id]?.name : null) ?? t("dataModels.conceptual.unavailableCard");
  };

  const visibleConnectSlots = connectIds.map((id) => projection?.nodes.some((n) => n.id === id && n.type !== "dmGroup") ? id : null) as [string | null, string | null];
  const visibleConnectIds = visibleConnectSlots.filter((id): id is string => id !== null);
  const endpointKey = (id: string) => `${data.entities.some((e) => e.id === id) ? "entity" : "context"}:${id}`;
  const beginConnecting = () => requestAction(() => {
    setConnecting(true);
    setRelationshipDraft(null);
    setPanelOpen(true);
    setConnectIds(selected && (selected.kind === "concept" || selected.kind === "context") ? [selected.id, null] : [null, null]);
    setReplacementSide(null); setConnectionNotice(null);
  });
  const openNewRelationship = () => { setRelationshipDraft(null); setRelationshipEnds([]); setRelationshipEdit(null); };
  const browseRows = browseShown === "concepts" ? data.entities.map((e) => ({ id: e.id, label: e.name, kind: "concept" as const }))
    : browseShown === "contextCards" ? (data.context_refs ?? []).map((c) => ({ id: c.id, label: endLabel(null, c.id), kind: "context" as const }))
    : browseShown === "groups" ? (data.groups ?? []).map((g) => ({ id: g.id, label: g.name, kind: "group" as const }))
    : relationshipOptions.map((r) => ({ id: r.id, label: `${endLabel(r.source_entity_id, r.source_context_id)} ${r.directed ? "→" : "↔"} ${r.name} ${r.directed ? "→" : "↔"} ${endLabel(r.target_entity_id, r.target_context_id)}`, kind: "relationship" as const }));
  const byRank = compareByRank(browseSearch);
  const browseResults = browseRows.filter((row) => searchRank(row.label, browseSearch) >= 0).sort((a, b) => byRank({ name: a.label }, { name: b.label }) || a.id.localeCompare(b.id));
  const openBrowser = (kind: NonNullable<typeof browseKind>) => { setBrowseSearch(""); setBrowseShown(kind); setBrowseKind(kind); };
  const navigateObject = (row: { id: string; label: string; kind: "concept" | "context" | "group" | "relationship" }) => {
    if (row.kind === "relationship") { navigateRelationship(row.id); setBrowseKind(null); return; }
    requestAction(() => {
      if (row.kind === "context") { setShowContext(true); setContextType(""); }
      setConnecting(false); setConnectIds([null, null]);
      setSelected({ kind: row.kind, id: row.id }); setPanelOpen(true); setBrowseKind(null); fitSoon([row.id]);
    });
  };

  const tools = (
    <>
      <Box sx={{ flex: 1 }} />
      <ToolButton label={t(explorerOpen ? "dataModels.explorer.close" : "dataModels.explorer.open")}
        icon="left_panel_open" onClick={() => setExplorerOpen(!explorerOpen)} />
      <ToolButton label={panelOpen ? t("dataModels.hidePanel") : t("dataModels.showPanel")}
        icon="right_panel_open" onClick={() => setPanelOpen(!panelOpen)} />
    </>
  );
  // A card type may refuse this role new cards, or allow what the role lacks elsewhere.
  const canRegister = !readOnly && !!roles.data?.concept_types.some((key) => hasTypePermission(user, "inventory.create", key));
  const canSetRoles = !!(user?.permissions?.["*"] || user?.permissions?.["admin.metamodel"]);
  const linkedIds = new Set(data.traces.filter((tr) => tr.mapping_kind === "realizes_concept" && tr.card).map((tr) => tr.entity_id));
  const conceptItems = (groupId: string | null) => data.entities
    .filter((e) => (e.group_id ?? null) === groupId)
    .map((e) => ({ id: e.id, name: e.name, linked: linkedIds.has(e.id) }));
  const groups = [...(data.groups ?? [])].sort((a, b) => a.ordinal - b.ordinal || a.name.localeCompare(b.name));
  const ungrouped = conceptItems(null);
  const explorerSections: ExplorerSection[] = [
    ...groups.map((g) => ({ id: g.id, label: g.name, icon: "folder_open", items: conceptItems(g.id), onOpen: () => navigateObject({ kind: "group", id: g.id, label: g.name }) })),
    ...(ungrouped.length || !groups.length ? [{ id: "ungrouped", label: t(groups.length ? "dataModels.conceptual.ungrouped" : "dataModels.conceptualNav.concepts"), icon: "category", items: ungrouped }] : []),
    ...(hasContext ? [{
      id: "context",
      label: t("dataModels.conceptual.context"),
      icon: "hub",
      items: (data.context_refs ?? []).map((c) => ({ id: c.id, name: endLabel(null, c.id), icon: types.find((ct) => ct.key === c.card?.type)?.icon || "category" })),
    }] : []),
  ];
  const openElement = (id: string) => {
    const isConcept = data.entities.some((e) => e.id === id);
    navigateObject({ kind: isConcept ? "concept" : "context", id, label: "" });
    if (explorerFloats) setExplorerOpen(false);
  };
  const openObject = (object: DmFindingObject) => {
    if (object.kind === "concept_relationship") navigateRelationship(object.id);
    else if (object.kind === "group") navigateObject({ kind: "group", id: object.id, label: object.name });
    else if (object.entity_id) navigateObject({ kind: "concept", id: object.entity_id, label: object.name });
  };
  const registered = registering ? data.entities.find((e) => e.id === registering) : undefined;

  return (
    <WorkspaceFrame publishingBlocked={dirty} session={{ ...session, undo: dirty ? [] : session.undo, redo: dirty ? [] : session.redo, doUndo: () => requestAction(session.doUndo), doRedo: () => requestAction(session.doRedo), publish: async () => requestAction(() => void session.publish()) }} tools={tools} focusMode={canvasPrefs.focusMode} onOpenObject={openObject}>
      <Dialog open={pendingAction !== null} onClose={() => { if (!resolving) setPendingAction(null); }} maxWidth="xs" fullWidth>
        <DialogTitle>{t("dataModels.editing.unsaved")}</DialogTitle>
        <DialogContent>{t("dataModels.editing.selectionPrompt")}</DialogContent>
        <DialogActions>
          <Button disabled={resolving} onClick={() => setPendingAction(null)}>{t("dataModels.cancel")}</Button>
          <Button disabled={resolving} onClick={() => void resolveEdits(false)}>{t("dataModels.editing.discard")}</Button>
          <Button variant="contained" disabled={resolving || readOnly} onClick={() => void resolveEdits(true)}>{t("dataModels.apply")}</Button>
        </DialogActions>
      </Dialog>
      <Dialog open={browseKind !== null} onClose={() => setBrowseKind(null)} fullWidth maxWidth="sm">
        <DialogTitle>{t(`dataModels.conceptualNav.${browseShown}`)}</DialogTitle>
        <DialogContent>
          <TextField fullWidth size="small" autoFocus label={t("dataModels.conceptualNav.searchObjects")} value={browseSearch} onChange={(e) => setBrowseSearch(e.target.value)} sx={{ mt: 1, mb: 1 }} />
          <Typography variant="caption" role="status">{t("dataModels.conceptualNav.resultCount", { n: browseResults.length, total: browseRows.length })}</Typography>
          <Stack component="ul" sx={{ listStyle: "none", p: 0, m: 0, maxHeight: 360, overflow: "auto" }}>
            {browseResults.map((row) => <Box component="li" key={row.id}><Button fullWidth sx={{ justifyContent: "flex-start", textTransform: "none", textAlign: "start" }} onClick={() => navigateObject(row)}>{row.label}</Button></Box>)}
          </Stack>
          {!browseResults.length && <Typography sx={{ py: 2 }}>{t(browseRows.length ? "dataModels.conceptualNav.noMatches" : browseShown === "contextCards" ? "dataModels.conceptualNav.addContextHelp" : "dataModels.conceptualNav.noObjects")}</Typography>}
          {browseShown === "contextCards" && !hasContext && !readOnly && <Button disabled={!pickTypes.length} onClick={() => requestAction(() => { setBrowseKind(null); setPicking(true); })}>{t("dataModels.conceptual.addFromInventory")}</Button>}
        </DialogContent>
        <DialogActions><Button onClick={() => setBrowseKind(null)}>{t("dataModels.cancel")}</Button></DialogActions>
      </Dialog>
      <Stack role="toolbar" aria-label={t("dataModels.conceptualNav.toolbar")} direction="row" spacing={1} useFlexGap alignItems="center"
        sx={{ px: 1.5, py: 0.5, flexWrap: "wrap", borderBottom: 1, borderColor: "divider", bgcolor: "background.paper" }}>
        <Button size="small" variant="outlined" startIcon={<span aria-hidden="true"><MaterialSymbol icon="add_box" size={18} /></span>}
          disabled={readOnly} onClick={() => requestAction(() => setNaming("concept"))}>{t("dataModels.conceptual.newConcept")}</Button>
        <Button size="small" startIcon={<span aria-hidden="true"><MaterialSymbol icon="input" size={18} /></span>}
          disabled={readOnly || pickTypes.length === 0} onClick={() => requestAction(() => setPicking(true))}>{t("dataModels.conceptual.addFromInventory")}</Button>
        <Button size="small" startIcon={<span aria-hidden="true"><MaterialSymbol icon="conversion_path" size={18} /></span>}
          disabled={readOnly || data.entities.length + (data.context_refs?.length ?? 0) < 2}
          onClick={() => requestAction(() => openNewRelationship())}>{t("dataModels.conceptual.addRelationship")}</Button>
        <Button size="small" aria-pressed={connecting} disabled={!canCreateRelationship} startIcon={<span aria-hidden="true"><MaterialSymbol icon="ads_click" size={18} /></span>} onClick={() => connecting ? setPanelOpen(true) : beginConnecting()}>{t("dataModels.conceptualNav.connectCards")}</Button>
        <ToolbarDivider />
        <Button size="small" startIcon={<span aria-hidden="true"><MaterialSymbol icon="compare_arrows" size={18} /></span>}
          onClick={() => requestAction(() => setComparing(true))}>{t("dataModels.conceptual.compareInventory")}</Button>
        <Button size="small" aria-haspopup="menu" aria-expanded={!!moreAnchor} endIcon={<span aria-hidden="true"><MaterialSymbol icon="expand_more" size={18} /></span>}
          onClick={(e) => setMoreAnchor(e.currentTarget)}>{t("dataModels.conceptualNav.more")}</Button>
        <Menu open={!!moreAnchor} anchorEl={moreAnchor} onClose={() => setMoreAnchor(null)} slotProps={{ list: { dense: true } }}>
          <MenuItem disabled={readOnly} onClick={() => { setMoreAnchor(null); requestAction(() => setNaming("group")); }}>
            <ListItemIcon><MaterialSymbol icon="create_new_folder" size={18} /></ListItemIcon>
            <ListItemText>{t("dataModels.conceptual.newGroup")}</ListItemText>
          </MenuItem>
          {canSetRoles && (
            <MenuItem onClick={() => { setMoreAnchor(null); requestAction(() => navigate("/admin/conceptual-roles")); }}>
              <ListItemIcon><MaterialSymbol icon="tune" size={18} /></ListItemIcon>
              <ListItemText>{t("dataModels.setup.rolesTitle")}</ListItemText>
            </MenuItem>
          )}
        </Menu>
        <Box sx={{ flex: 1 }} />
        <Tooltip title={t("dataModels.conceptual.purpose")}><span tabIndex={0} aria-label={t("dataModels.conceptualNav.about")}><MaterialSymbol icon="info" size={18} /></span></Tooltip>
        {filtersActive && <Typography variant="caption" color="primary" role="status" sx={{ maxWidth: 170, overflowWrap: "anywhere" }}>{filterStatus}</Typography>}
        {hasContext && filtersActive && <Button size="small" onClick={resetFilters}>{t("dataModels.conceptualNav.resetFilters")}</Button>}
        <Button size="small" aria-haspopup="dialog" aria-expanded={!!filterAnchor} startIcon={<span aria-hidden="true"><MaterialSymbol icon="filter_list" size={18} /></span>} onClick={(e) => setFilterAnchor(e.currentTarget)}>{t("dataModels.conceptualNav.contextFilters")}</Button>
      </Stack>
      <Popover open={!!filterAnchor} anchorEl={filterAnchor} onClose={() => setFilterAnchor(null)} anchorOrigin={{ vertical: "bottom", horizontal: "right" }}>
      <Stack role="dialog" aria-label={t("dataModels.conceptualNav.contextFilters")} spacing={1} sx={{ p: 2, width: 280 }}>
        {!hasContext && <>
          <Typography variant="body2">{t("dataModels.conceptualNav.addContextHelp")}</Typography>
          {!readOnly && <Button disabled={!pickTypes.length} onClick={() => requestAction(() => { setFilterAnchor(null); setPicking(true); })}>{t("dataModels.conceptual.addFromInventory")}</Button>}
        </>}
        {hasContext && <><FormControlLabel sx={{ mr: 1 }} control={<Switch size="small" checked={showContext} onChange={(e) => setShowContext(e.target.checked)} />}
          label={<Typography variant="body2">{t("dataModels.conceptual.showContext")}</Typography>} />
        {showContext && <TextField select size="small" label={t("dataModels.conceptual.contextType")} value={contextType}
          slotProps={{ select: { displayEmpty: true, renderValue: (v) => v ? (types.find((ct) => ct.key === v) ? typeLabel(types.find((ct) => ct.key === v)!) : String(v)) : t("dataModels.conceptual.allContext") } }}
          onChange={(e) => setContextType(e.target.value)} sx={{ minWidth: 170 }}>
          <MenuItem value="">{t("dataModels.conceptual.allContext")}</MenuItem>
          {[...new Set((data.context_refs ?? []).map((c) => c.card?.type).filter((v): v is string => !!v))].map((key) => <MenuItem key={key} value={key}>{types.find((ct) => ct.key === key) ? typeLabel(types.find((ct) => ct.key === key)!) : key}</MenuItem>)}
        </TextField>}
        <Button size="small" disabled={!filtersActive} onClick={resetFilters}>{t("dataModels.conceptualNav.resetFilters")}</Button></>}
      </Stack></Popover>
      <Box ref={setHost} data-testid="dm-conceptual-body" sx={{ display: "flex", flex: 1, minHeight: 0, position: "relative" }}>
        <WorkspaceSidePanel side="start" mode={layout.catalog.mode} open={explorerOpen} width={layout.catalog.width} minWidth={220} maxWidth={layout.catalog.maxWidth} title={t("dataModels.explorer.title")} openLabel={t("dataModels.explorer.open")} closeLabel={t("dataModels.explorer.close")} resizeLabel={t("dataModels.explorer.resize")} onOpen={() => setExplorerOpen(true)} onClose={() => setExplorerOpen(false)} onResize={setExplorerWidth} onCommit={setExplorerWidth} testId="dm-conceptual-explorer">
          <ModelExplorer
            sections={explorerSections}
            listLabel={t("dataModels.explorer.elements")}
            searchLabel={t("dataModels.conceptualNav.searchObjects")}
            filters={["linked", "modelOnly"]}
            selectedId={selected?.id ?? null}
            onSelect={openElement}
            footer={<Box sx={{ p: 1, pt: 1.5, borderTop: 1, borderColor: "divider", flexShrink: 0 }}>
              {relationshipOptions.length ? <TextField select size="small" label={t("dataModels.conceptualNav.relationships")} value={activeRelationship?.id ?? ""} disabled={!relationshipOptions.length}
          fullWidth slotProps={{ select: { displayEmpty: true, renderValue: (value) => relationshipOptions.find((r) => r.id === value)?.name ?? t("dataModels.conceptualNav.browse", { n: relationshipOptions.length }) } }}
          onChange={(e) => navigateRelationship(e.target.value)}>
          <MenuItem value="" disabled>{t("dataModels.conceptualNav.browse", { n: relationshipOptions.length })}</MenuItem>
          {relationshipOptions.map((r) => <MenuItem key={r.id} value={r.id} sx={{ whiteSpace: "normal" }}>{endLabel(r.source_entity_id, r.source_context_id)} {r.directed ? "→" : "↔"} {r.name} {r.directed ? "→" : "↔"} {endLabel(r.target_entity_id, r.target_context_id)}</MenuItem>)}
        </TextField> : <Typography variant="body2" color="text.secondary">{t("dataModels.conceptualNav.noRelationships")}</Typography>}
            </Box>}
          />
        </WorkspaceSidePanel>
        <Box ref={canvasRef} sx={{ flex: 1, minWidth: 0, position: "relative" }}>
          {data.entities.length === 0 && (data.context_refs?.length ?? 0) === 0 && (
            <Stack
              spacing={1.5}
              alignItems="center"
              sx={{ position: "absolute", inset: 0, justifyContent: "center", zIndex: 1, pointerEvents: "none" }}
            >
              <Typography color="text.secondary">{t("dataModels.conceptual.emptyCanvas")}</Typography>
              {canEdit && (
                <Stack direction="row" spacing={1} sx={{ pointerEvents: "auto" }}>
                  <Button variant="contained" disabled={readOnly || pickTypes.length === 0} onClick={() => requestAction(() => setPicking(true))}>
                    {t("dataModels.conceptual.addFromInventory")}
                  </Button>
                  <Button disabled={readOnly} onClick={() => requestAction(() => setNaming("concept"))}>
                    {t("dataModels.conceptual.newConcept")}
                  </Button>
                </Stack>
              )}
            </Stack>
          )}
          <ErdCanvas
            nodes={nodes}
            edges={placedEdges}
            showControls={false}
            showMiniMap={canvasPrefs.minimap}
            fitViewOptions={fitOptions}
            nodeTypes={NODE_TYPES}
            edgeTypes={EDGE_TYPES}
            elementsSelectable={!connecting}
            onNodesChange={(changes) => onNodesChange(connecting ? changes.filter((change) => change.type !== "select") : changes)}
            onEdgesChange={(changes) => onEdgesChange(connecting ? changes.filter((change) => change.type !== "select") : changes)}
            onNodeDragStop={onNodeDragStop}
            onNodeClick={(_, n) => {
              if (connecting) {
                if (n.type === "dmGroup") { setConnectionNotice("group"); return; }
                const existing = visibleConnectSlots.indexOf(n.id);
                if (replacementSide !== null && existing !== -1 && existing !== replacementSide) { setConnectionNotice("duplicate"); return; }
                const slot = replacementSide ?? (existing !== -1 ? existing : visibleConnectSlots.indexOf(null));
                if (slot === -1) { setConnectionNotice("limit"); return; }
                requestAction(() => {
                  const next: [string | null, string | null] = [...visibleConnectSlots];
                  next[slot] = replacementSide === null && existing !== -1 ? null : n.id;
                  setConnectIds(next); setReplacementSide(null); setConnectionNotice(null);
                });
              } else select({ kind: n.type === "dmContext" ? "context" : n.type === "dmGroup" ? "group" : "concept", id: n.id });
            }}
            onEdgeClick={(_, e) => navigateRelationship(e.id, false)}
            onEdgeDoubleClick={(_, e) => { if (!readOnly) requestAction(() => setRelationshipEdit(e.id)); }}
            onPaneClick={() => requestAction(() => { setConnecting(false); setConnectIds([null, null]); setSelected(null); if (layout.inspector.mode === "overlay") setPanelOpen(false); })}
            deleteKeyCode={null}
            nodesConnectable={false}
            nodesDraggable={canLayout && !connecting}
          />
          <CanvasControls
            onFit={() => fitSoon()}
            onArrange={canEdit ? () => requestAction(() => void autoArrange()) : undefined}
            arrangeDisabled={!canLayout || data.entities.length + (data.context_refs?.length ?? 0) < 2}
            minimap={canvasPrefs.minimap}
            onMinimap={canvasPrefs.setMinimap}
            focusMode={canvasPrefs.focusMode}
            onFocusMode={canvasPrefs.setFocusMode}
          />
        </Box>
        <WorkspaceSidePanel side="end" mode={layout.inspector.mode} open={panelOpen} width={layout.inspector.width} minWidth={260} maxWidth={layout.inspector.maxWidth} title={t("dataModels.conceptual.inspector")} openLabel={t("dataModels.showPanel")} closeLabel={t("dataModels.hidePanel")} resizeLabel={t("dataModels.conceptual.resizeInspector")} onOpen={() => setPanelOpen(true)} onClose={() => setPanelOpen(false)} onResize={setPanelWidth} onCommit={setPanelWidth} testId="dm-conceptual-panel">
          <Box sx={{ flexShrink: 0, p: 1, borderBottom: 1, borderColor: "divider" }} data-testid="conceptual-inspector-navigation">
            <Button size="small" disabled={!selected && !connecting} onClick={() => requestAction(() => { setSelected(null); setConnecting(false); setConnectIds([null, null]); })}>{t("dataModels.conceptualNav.overview")}</Button>
          </Box>
          {connecting && <Stack spacing={1} role="region" aria-label={t("dataModels.conceptualNav.connectionPanel")} sx={{ p: 1.5, flexShrink: 0, flex: 1, minHeight: 0, overflow: "auto", borderBottom: 1, borderColor: "divider", bgcolor: "action.hover" }}>
            <Typography variant="subtitle2">{t("dataModels.conceptualNav.connectionPanel")}</Typography>
            <Typography variant="caption" role="status" sx={{ minHeight: 54, lineHeight: "18px" }}>{connectionNotice ? t(`dataModels.conceptualNav.selectionNotice.${connectionNotice}`) : replacementSide !== null ? t(`dataModels.conceptualNav.${replacementSide === 0 ? "pickFrom" : "pickTo"}`) : t("dataModels.conceptualNav.selectPair", { n: visibleConnectIds.length })}</Typography>
            {(["source", "target"] as const).map((side, index) => {
              const id = visibleConnectSlots[index];
              return <Box key={side} sx={{ border: 1, borderColor: replacementSide === index ? "primary.main" : "divider", borderRadius: 1, p: 1 }}>
                <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}><strong>{t(`dataModels.conceptual.${side}`)}: </strong><span dir="auto">{id ? endLabel(data.entities.some((e) => e.id === id) ? id : null, data.context_refs?.some((c) => c.id === id) ? id : null) : t(`dataModels.conceptualUx.${index ? "chooseTarget" : "chooseSource"}`)}</span></Typography>
                <Box sx={{ minHeight: 32 }}>
                  {replacementSide === index ? <Button size="small" onClick={() => { setReplacementSide(null); setConnectionNotice(null); }}>{t("dataModels.conceptualNav.cancelReplacement")}</Button> : <Button size="small" onClick={() => { setReplacementSide(index as 0 | 1); setConnectionNotice(null); }}>{t(`dataModels.conceptualNav.${index ? "changeTo" : "changeFrom"}`)}</Button>}
                </Box>
              </Box>;
            })}
            <Stack direction="row" spacing={1} useFlexGap role="group" aria-label={t("dataModels.conceptualNav.endpointActions")} sx={{ flexWrap: "wrap" }}>
              <Button size="small" disabled={visibleConnectIds.length !== 2} startIcon={<span aria-hidden="true"><MaterialSymbol icon="swap_horiz" size={18} /></span>} onClick={() => { setConnectIds([visibleConnectSlots[1], visibleConnectSlots[0]]); setReplacementSide(null); setConnectionNotice(null); }}>{t("dataModels.conceptualNav.swapEndpoints")}</Button>
              <Button size="small" disabled={!visibleConnectIds.length} onClick={() => { setConnectIds([null, null]); setReplacementSide(null); setConnectionNotice(null); }}>{t("dataModels.conceptualNav.clearSelection")}</Button>
              <Button size="small" disabled={!visibleConnectIds.length} onClick={() => fitSoon(visibleConnectIds)}>{t("dataModels.conceptualNav.focus")}</Button>
            </Stack>
            <Divider sx={{ my: 1 }} />
            <Stack spacing={1} role="group" aria-label={t("dataModels.conceptualNav.nextStep")}>
              <Typography variant="caption" color="text.secondary">{t("dataModels.conceptualNav.detailsHint")}</Typography>
              <Button fullWidth variant="contained" sx={{ textTransform: "none" }} disabled={readOnly || visibleConnectIds.length !== 2 || replacementSide !== null} onClick={() => requestAction(() => { setRelationshipEnds(visibleConnectIds.map(endpointKey)); setRelationshipEdit(null); })}>{t("dataModels.conceptualNav.continueDetails")}</Button>
              <Button size="small" sx={{ alignSelf: "flex-start" }} onClick={() => { setConnecting(false); setConnectIds([null, null]); setReplacementSide(null); setConnectionNotice(null); }}>{t("dataModels.conceptualNav.cancelConnection")}</Button>
            </Stack>
          </Stack>}
          {!connecting && <Box sx={{ p: 2, overflow: "auto", flex: 1, minHeight: 0 }} data-testid="conceptual-inspector-content">
            {!selected && <Stack spacing={1.5}>
              <Typography variant="subtitle2">{t("dataModels.conceptualNav.overview")}</Typography>
              <Stack spacing={0.5}>
                {([["concepts", data.entities.length], ["contextCards", data.context_refs?.length ?? 0], ["relationships", relationshipOptions.length], ["groups", data.groups?.length ?? 0]] as const).map(([key, count]) => <Button key={key} sx={{ justifyContent: "space-between", textTransform: "none" }} onClick={() => openBrowser(key)}><span>{t(`dataModels.conceptualNav.${key}`)}</span><span>{count}</span></Button>)}
              </Stack>
              <Typography variant="body2" color="text.secondary">{t("dataModels.conceptual.selectHint")}</Typography>
              {!relationshipOptions.length && <Typography variant="body2" color="text.secondary">{t(readOnly ? "dataModels.conceptualNav.emptyReadOnly" : canCreateRelationship ? "dataModels.conceptualNav.emptyGuidance" : "dataModels.conceptualNav.needEndpoints")}</Typography>}
              {!readOnly && <Button variant="outlined" disabled={!canCreateRelationship} onClick={() => requestAction(() => openNewRelationship())}>{t("dataModels.conceptual.addRelationship")}</Button>}
            </Stack>}
            {selected?.kind === "relationship" && <SelectionDetails content={data} selected={selected} />}
            {selected && selected.kind !== "relationship" && <ConceptualInspector modelId={modelId} onDirtyChange={setDirty} editorRef={editorRef} key={`${selected.kind}:${selected.id}`} content={data} selected={selected} roles={roles.data} readOnly={readOnly} onAddRelationship={() => requestAction(() => openNewRelationship())} onSelectRelationship={(id) => navigateRelationship(id)} onRegister={canRegister ? () => requestAction(() => setRegistering(selected.id)) : undefined} onRun={async (ops) => !!(await run(ops))} />}
            {activeRelationship && <Stack spacing={1} sx={{ mb: 1 }}>
              <Stack direction="row" alignItems="center" spacing={1}>
                <ToolButton label={t("dataModels.conceptualNav.previous")} icon={isRtl ? "chevron_right" : "chevron_left"} disabled={relationshipOptions.length < 2} onClick={() => navigateRelationship(relationshipOptions[(relationshipIndex + relationshipOptions.length - 1) % relationshipOptions.length].id)} />
                <Typography variant="caption">{t("dataModels.conceptualNav.position", { n: relationshipIndex + 1, total: relationshipOptions.length })}</Typography>
                <ToolButton label={t("dataModels.conceptualNav.next")} icon={isRtl ? "chevron_left" : "chevron_right"} disabled={relationshipOptions.length < 2} onClick={() => navigateRelationship(relationshipOptions[(relationshipIndex + 1) % relationshipOptions.length].id)} />
                <Button size="small" onClick={() => navigateRelationship(activeRelationship.id)}>{t("dataModels.conceptualNav.focus")}</Button>
              </Stack>
              {(["source", "target"] as const).map((side) => {
                const entityId = activeRelationship[`${side}_entity_id`], contextId = activeRelationship[`${side}_context_id`];
                return <Button key={side} size="small" sx={{ justifyContent: "flex-start", textTransform: "none" }} onClick={() => { select({ kind: entityId ? "concept" : "context", id: entityId ?? contextId! }); fitSoon([entityId ?? contextId!]); }}>{t(`dataModels.conceptual.${side}`)}: {endLabel(entityId, contextId)}</Button>;
              })}
            </Stack>}
            {selected?.kind === "relationship" && <Button disabled={readOnly} onClick={() => setRelationshipEdit(selected.id)}>{t("dataModels.conceptual.editRelationship")}</Button>}
            {selected && canEdit && (
              <>
                <Divider sx={{ my: 2 }} />
                <Button
                  color="error"
                  disabled={readOnly}
                  startIcon={<span aria-hidden="true"><MaterialSymbol icon="delete" size={18} /></span>}
                  onClick={() => requestAction(() => void remove())}
                >
                  {t(`dataModels.conceptual.remove.${selected.kind}`)}
                </Button>
              </>
            )}
          </Box>}
        </WorkspaceSidePanel>
      </Box>
      {relationshipEdit !== undefined && <ConceptRelationshipDialog content={data} initialDraft={relationshipEdit === null ? relationshipDraft : null} onBack={relationshipEdit === null && connecting ? (draft) => {
        const ends = [draft.source, draft.target].map((key) => { const end = parseEnd(key); return end.entity_id ?? end.context_id; });
        if ([draft.source, draft.target].some((key) => key.startsWith("context:"))) { setShowContext(true); setContextType(""); }
        setRelationshipDraft(draft); setConnectIds([ends[0], ends[1]]); setReplacementSide(null); setConnectionNotice(null); setRelationshipEdit(undefined); setRelationshipEnds([]); setConnecting(true); setPanelOpen(true);
      } : undefined} initialTarget={relationshipEdit === null ? relationshipEnds[1] : undefined} initialSource={relationshipEdit === null && relationshipEnds.length ? relationshipEnds[0] : selected?.kind === "concept" ? `entity:${selected.id}` : selected?.kind === "context" ? `context:${selected.id}` : ""} existing={data.concept_relationships?.find((r) => r.id === relationshipEdit) ?? null} onClose={() => { setRelationshipDraft(null); setRelationshipEdit(undefined); setRelationshipEnds([]); setConnecting(false); setConnectIds([null, null]); }} onApply={async (ops) => !!(await run(ops))} />}
      {comparing && <InventoryComparisonPanel modelId={modelId} content={data} readOnly={readOnly} onClose={() => setComparing(false)} onRegister={canRegister ? setRegistering : undefined} onRun={async (ops) => !!(await run(ops))} />}
      {naming === "concept" && <NewConceptDialog content={data} onClose={() => setNaming(null)} onCreate={addConcept} />}
      {naming === "group" && <NewGroupDialog content={data} onClose={() => setNaming(null)} onCreate={addGroup} />}
      {registered && <RegisterConceptDialog concept={{ id: registered.id, name: registered.name, definition: registered.definition ?? null }} conceptTypes={roles.data?.concept_types ?? []} onClose={() => setRegistering(null)} onRun={async (ops) => !!(await run(ops))} />}
      <CardMultiPicker
        open={picking}
        onClose={() => setPicking(false)}
        value={[]}
        types={pickTypes}
        title={t("dataModels.conceptual.pickTitle")}
        applyLabel={(count) => t("dataModels.conceptual.pickApply", { count })}
        onChange={(ids) => {
          setPicking(false);
          if (ids.length) setDiscoverIds(ids);
        }}
      />
      {discoverIds && (
        <DiscoveryPreviewDialog
          open
          modelId={modelId}
          cardIds={discoverIds}
          content={data}
          onClose={() => setDiscoverIds(null)}
          onApply={applyDiscovery}
        />
      )}
    </WorkspaceFrame>
  );
}

/** What is selected, read-only: editing it is WP-D's dialogs and inspectors. */
export function SelectionDetails({ content, selected }: { content: DmContent; selected: Selected }) {
  const { t } = useTranslation("diagrams");
  const { types, relationTypes } = useMetamodel();
  const typeLabel = useTypeLabel();
  const relationLabel = useRelationLabel();
  const typeName = (key: string | null | undefined) => {
    const ct = key ? types.find((x) => x.key === key) : undefined;
    return ct ? typeLabel(ct) : key ?? "";
  };
  const endName = (entityId: string | null, contextId: string | null) => {
    if (entityId) return content.entities.find((e) => e.id === entityId)?.name ?? "";
    const ref = (content.context_refs ?? []).find((c) => c.id === contextId);
    return ref?.card?.name ?? content.card_labels?.[ref?.card_id ?? ""]?.name ?? t("dataModels.conceptual.unavailableCard");
  };
  const row = (label: string, value: string) => (
    <Box key={label} sx={{ mb: 1.25 }}>
      <Typography variant="caption" color="text.secondary" component="div">
        {label}
      </Typography>
      <Typography variant="body2" dir="auto">
        <LinkifiedText text={value} />
      </Typography>
    </Box>
  );

  if (!selected) {
    return (
      <Typography variant="body2" color="text.secondary">
        {t("dataModels.conceptual.selectHint")}
      </Typography>
    );
  }
  if (selected.kind === "concept") {
    const e = content.entities.find((x) => x.id === selected.id);
    if (!e) return null;
    const trace = content.traces.find((tr) => tr.entity_id === e.id && tr.mapping_kind === "realizes_concept");
    const group = (content.groups ?? []).find((g) => g.id === e.group_id);
    const rels = (content.concept_relationships ?? []).filter(
      (r) => r.source_entity_id === e.id || r.target_entity_id === e.id,
    );
    return (
      <Box>
        <Typography variant="overline">{t("dataModels.conceptual.concept")}</Typography>
        {row(t("dataModels.conceptual.name"), e.name)}
        {row(t("dataModels.conceptual.definition"), e.definition || t("dataModels.conceptual.noDefinition"))}
        {row(
          t("dataModels.conceptual.inventoryCard"),
          trace?.card ? `${trace.card.name} · ${typeName(trace.card.type)}` : t("dataModels.conceptual.draftConcept"),
        )}
        {row(t("dataModels.conceptual.group"), group?.name ?? t("dataModels.conceptual.ungrouped"))}
        {row(
          t("dataModels.conceptual.relationships"),
          rels.length ? rels.map((r) => r.name).join(", ") : t("dataModels.conceptual.noRelationships"),
        )}
      </Box>
    );
  }
  if (selected.kind === "context") {
    const c = (content.context_refs ?? []).find((x) => x.id === selected.id);
    if (!c) return null;
    const captured = content.card_labels?.[c.card_id];
    return (
      <Box>
        <Typography variant="overline">{t("dataModels.conceptual.context")}</Typography>
        {row(t("dataModels.conceptual.name"), c.card?.name ?? captured?.name ?? t("dataModels.conceptual.unavailableCard"))}
        {row(t("dataModels.conceptual.cardType"), typeName(c.card?.type ?? captured?.type))}
        {row(t("dataModels.conceptual.relationships"), (content.concept_relationships ?? []).filter((r) => r.source_context_id === c.id || r.target_context_id === c.id).map((r) => r.name).join(", ") || t("dataModels.conceptual.noRelationships"))}
        {row(
          t("dataModels.conceptual.role"),
          c.role === "scope" ? t("dataModels.conceptual.scope") : t("dataModels.conceptual.context"),
        )}
      </Box>
    );
  }
  if (selected.kind === "group") {
    const g = (content.groups ?? []).find((x) => x.id === selected.id);
    if (!g) return null;
    const members = content.entities.filter((e) => e.group_id === g.id).length;
    return (
      <Box>
        <Typography variant="overline">{t("dataModels.conceptual.groupHeading")}</Typography>
        {row(t("dataModels.conceptual.name"), g.name)}
        {row(t("dataModels.conceptual.domainAssociation"), g.domain_card?.name ?? t("dataModels.conceptual.noDomain"))}
        {row(t("dataModels.conceptual.members"), `${members}: ${content.entities.filter((e) => e.group_id === g.id).map((e) => e.name).join(", ")}`)}
      </Box>
    );
  }
  const r = (content.concept_relationships ?? []).find((x) => x.id === selected.id);
  if (!r) return null;
  const rt = r.relation_type ? relationTypes.find((x) => x.key === r.relation_type) : undefined;
  const betweenConcepts = !!(r.source_entity_id && r.target_entity_id);
  const card = (v: string | null) => v ?? t("dataModels.conceptual.notStated");
  return (
    <Box>
      <Typography variant="overline">{t("dataModels.conceptual.relationship")}</Typography>
      {row(t("dataModels.conceptual.name"), r.name)}
      {row(
        t("dataModels.conceptual.reads"),
        `${endName(r.source_entity_id, r.source_context_id)} ${r.directed ? "→" : "↔"} ${r.name} ${r.directed ? "→" : "↔"} ${endName(r.target_entity_id, r.target_context_id)}`,
      )}
      {r.reverse_name && row(t("dataModels.conceptual.reverseName"), r.reverse_name)}
      {r.relation_type && row(t("dataModels.conceptual.relationType"), rt ? relationLabel(rt) : r.relation_type)}
      {betweenConcepts &&
        row(
          t("dataModels.conceptual.cardinality"),
          `${card(r.source_cardinality)} : ${card(r.target_cardinality)}`,
        )}
      {row(
        t("dataModels.conceptual.origin"),
        r.origin === "manual"
          ? t("dataModels.conceptual.manualRelationship")
          : r.inventory_source_card_id && r.inventory_target_card_id
            ? t("dataModels.conceptual.fromInventory")
            : t("dataModels.conceptual.inventorySourceUnavailable"),
      )}
      {r.definition && row(t("dataModels.conceptual.definition"), r.definition)}
    </Box>
  );
}
