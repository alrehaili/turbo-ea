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
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Divider from "@mui/material/Divider";
import FormControlLabel from "@mui/material/FormControlLabel";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import MenuItem from "@mui/material/MenuItem";
import Menu from "@mui/material/Menu";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
import { useUnsavedChangesGuard } from "@/hooks/useUnsavedChangesGuard";
import WorkspaceSidePanel from "../catalog/WorkspaceSidePanel";
import { catalogLayout } from "../catalog/catalogLayout";
import { useElementWidth } from "../useElementWidth";
import ConceptRelationshipDialog from "./ConceptRelationshipDialog";
import ConceptualInspector from "./ConceptualInspector";
import InventoryComparisonPanel from "./InventoryComparisonPanel";
import Typography from "@mui/material/Typography";
import { useEdgesState, useNodesState, useReactFlow, type Edge, type EdgeTypes, type Node, type NodeTypes } from "@xyflow/react";
import CardMultiPicker from "@/components/CardMultiPicker";
import MaterialSymbol from "@/components/MaterialSymbol";
import LinkifiedText from "@/components/LinkifiedText";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useAuthContext } from "@/hooks/AuthContext";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useRelationLabel, useTypeLabel } from "@/hooks/useResolveLabel";
import type { DmContent, DmRoles } from "@/types";
import ErdCanvas from "../ErdCanvas";
import { placeBeside, type Rect } from "../erdLayout";
import WorkspaceFrame, { ToolButton, WorkspaceGate } from "../workspace/WorkspaceFrame";
import { sessionReady, type ModelSession } from "../workspace/useModelSession";
import { ConceptNode, ContextNode, GroupNode } from "./ConceptualNodes";
import {
  CONCEPT_HEIGHT,
  CONCEPT_WIDTH,
  CONTEXT_HEIGHT,
  CONTEXT_WIDTH,
  projectConceptual,
  type ConceptualNode,
  type SemanticEdgeData,
} from "./conceptualProjection";
import DiscoveryPreviewDialog from "./DiscoveryPreviewDialog";
import type { DiscoveryPlan } from "./discoveryOps";
import SemanticEdge from "./SemanticEdge";
import { conceptualLayout } from "./conceptualLayout";
import { Link as RouterLink } from "react-router";

const NODE_TYPES: NodeTypes = { dmConcept: ConceptNode, dmContext: ContextNode, dmGroup: GroupNode };
const EDGE_TYPES: EdgeTypes = { dmSemantic: SemanticEdge };

type Selected = { kind: "concept" | "context" | "group" | "relationship"; id: string } | null;

const conceptSize = { width: CONCEPT_WIDTH, height: CONCEPT_HEIGHT };
const contextSize = { width: CONTEXT_WIDTH, height: CONTEXT_HEIGHT };

export default function ConceptualWorkspaceBody({ session }: { session: ModelSession }) {
  const { t } = useTranslation("diagrams");
  const { types } = useMetamodel();
  const { user } = useAuthContext();
  const prefsKey = `turboea.conceptual.${user?.id ?? "anonymous"}`;
  const typeLabel = useTypeLabel();
  const { modelId, content, view, canEdit, canLayout, readOnly, run, patchView } = session;
  const flow = useReactFlow();
  const [selected, setSelected] = useState<Selected>(null);
  const [dirty, setDirty] = useState(false);
  const editorRef = useRef<{ save: () => Promise<boolean>; discard: () => void } | null>(null);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  const [resolving, setResolving] = useState(false);
  const [moreAnchor, setMoreAnchor] = useState<HTMLElement | null>(null);
  useUnsavedChangesGuard(dirty, t("dataModels.editing.leaveConfirm"));
  const requestAction = (action: () => void) => {
    if (dirty) setPendingAction(() => action);
    else action();
  };
  const select = (next: Selected) => {
    if (next?.id === selected?.id && next?.kind === selected?.kind) { setPanelOpen(true); return; }
    requestAction(() => { setSelected(next); setPanelOpen(true); });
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
  const layout = catalogLayout(width, { catalog: null, inspector: panelWidth }, { catalog: false, inspector: panelOpen });
  const [picking, setPicking] = useState(false);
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
    setNodes(projection.nodes);
    setEdges(projection.edges);
  }, [projection, setNodes, setEdges]);

  const canvasRef = useRef<HTMLDivElement>(null);
  const fitSoon = useCallback(() => {
    window.setTimeout(() => void flow.fitView({ padding: 0.15, duration: 300 }), 60);
  }, [flow]);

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

  const addConcept = async () => {
    const id = crypto.randomUUID();
    const n = (content.data?.entities.length ?? 0) + 1;
    const res = await run([{ op: "entity.create", id, name: t("dataModels.conceptual.newConceptName", { n }) }]);
    if (!res) return;
    const [spot] = placeBeside(placedRects(), [conceptSize], viewCentre());
    await patchView({ [id]: { ...spot, collapsed: false } });
    setSelected({ kind: "concept", id });
    setPanelOpen(true);
  };

  /** One command for everything kept in the preview, then place the new boxes beside the old. */
  const applyDiscovery = async (plan: DiscoveryPlan) => {
    const res = await run(plan.ops);
    if (!res) return false;
    const ids = [...plan.entityIds, ...plan.contextIds];
    const sizes = [...plan.entityIds.map(() => conceptSize), ...plan.contextIds.map(() => contextSize)];
    const spots = placeBeside(placedRects(), sizes, viewCentre());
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

  const tools = (
    <>
      <Box sx={{ flex: 1 }} />
      <ToolButton label={panelOpen ? t("dataModels.hidePanel") : t("dataModels.showPanel")}
        icon="view_sidebar" onClick={() => setPanelOpen(!panelOpen)} />
    </>
  );
  const menuAction = (action: () => void) => { setMoreAnchor(null); requestAction(action); };

  return (
    <WorkspaceFrame publishingBlocked={dirty} session={{ ...session, undo: dirty ? [] : session.undo, redo: dirty ? [] : session.redo, doUndo: () => requestAction(session.doUndo), doRedo: () => requestAction(session.doRedo), publish: async () => requestAction(() => void session.publish()) }} tools={tools}>
      <Dialog open={pendingAction !== null} onClose={() => { if (!resolving) setPendingAction(null); }} maxWidth="xs" fullWidth>
        <DialogTitle>{t("dataModels.editing.unsaved")}</DialogTitle>
        <DialogContent>{t("dataModels.editing.selectionPrompt")}</DialogContent>
        <DialogActions>
          <Button disabled={resolving} onClick={() => setPendingAction(null)}>{t("dataModels.cancel")}</Button>
          <Button disabled={resolving} onClick={() => void resolveEdits(false)}>{t("dataModels.editing.discard")}</Button>
          <Button variant="contained" disabled={resolving || readOnly} onClick={() => void resolveEdits(true)}>{t("dataModels.apply")}</Button>
        </DialogActions>
      </Dialog>
      <Box sx={{ px: 2, py: 0.75, borderBottom: 1, borderColor: "divider" }}>
        <Typography variant="subtitle2">{t("dataModels.conceptual.levelTitle")}</Typography>
        <Typography variant="caption" color="text.secondary">{t("dataModels.conceptual.purpose")}</Typography>
      </Box>
      <Stack direction="row" spacing={1} useFlexGap alignItems="center"
        sx={{ px: 2, py: 1, flexWrap: "wrap", borderBottom: 1, borderColor: "divider", bgcolor: "background.paper" }}>
        <Button size="small" variant="outlined" startIcon={<span aria-hidden="true"><MaterialSymbol icon="add_box" size={18} /></span>}
          disabled={readOnly} onClick={() => requestAction(() => void addConcept())}>{t("dataModels.conceptual.newConcept")}</Button>
        <Button size="small" startIcon={<span aria-hidden="true"><MaterialSymbol icon="inventory_2" size={18} /></span>}
          disabled={readOnly || pickTypes.length === 0} onClick={() => requestAction(() => setPicking(true))}>{t("dataModels.conceptual.addFromInventory")}</Button>
        <Button size="small" startIcon={<span aria-hidden="true"><MaterialSymbol icon="conversion_path" size={18} /></span>}
          disabled={readOnly || data.entities.length + (data.context_refs?.length ?? 0) < 2}
          onClick={() => requestAction(() => setRelationshipEdit(null))}>{t("dataModels.conceptual.addRelationship")}</Button>
        <Box sx={{ flex: 1 }} />
        <Button size="small" aria-haspopup="menu" aria-expanded={!!moreAnchor} onClick={(e) => setMoreAnchor(e.currentTarget)}
          endIcon={<span aria-hidden="true"><MaterialSymbol icon="expand_more" size={18} /></span>}>{t("editor.toolbar.moreActions")}</Button>
        <Menu anchorEl={moreAnchor} open={!!moreAnchor} onClose={() => setMoreAnchor(null)}>
          <MenuItem disabled={readOnly} onClick={() => menuAction(() => {
            const id = crypto.randomUUID();
            void run([{ op: "group.create", id, name: t("dataModels.conceptual.newGroupName", { n: (data.groups?.length ?? 0) + 1 }), ordinal: data.groups?.length ?? 0 }]).then((res) => { if (res) { setSelected({ kind: "group", id }); setPanelOpen(true); } });
          })}>{t("dataModels.conceptual.newGroup")}</MenuItem>
          <MenuItem onClick={() => menuAction(() => setComparing(true))}>{t("dataModels.conceptual.compareInventory")}</MenuItem>
          <MenuItem disabled={!canLayout || data.entities.length + (data.context_refs?.length ?? 0) < 2} onClick={() => menuAction(() => void autoArrange())}>{t("dataModels.autoArrange")}</MenuItem>
          <MenuItem onClick={() => menuAction(() => void session.validate())}>{t("dataModels.validate")}</MenuItem>
          {(user?.permissions?.["*"] || user?.permissions?.["admin.metamodel"]) && <MenuItem component={RouterLink} to="/admin/conceptual-roles">{t("dataModels.setup.rolesTitle")}</MenuItem>}
        </Menu>
      </Stack>
      <Stack direction="row" spacing={1} useFlexGap alignItems="center" sx={{ px: 2, py: 0.5, flexWrap: "wrap", borderBottom: 1, borderColor: "divider" }}>
        <FormControlLabel sx={{ mr: 1 }} control={<Switch size="small" checked={showContext} onChange={(e) => setShowContext(e.target.checked)} />}
          label={<Typography variant="body2">{t("dataModels.conceptual.showContext")}</Typography>} />
        {showContext && <TextField select size="small" label={t("dataModels.conceptual.contextType")} value={contextType}
          slotProps={{ select: { displayEmpty: true, renderValue: (v) => v ? (types.find((ct) => ct.key === v) ? typeLabel(types.find((ct) => ct.key === v)!) : String(v)) : t("dataModels.conceptual.allContext") } }}
          onChange={(e) => setContextType(e.target.value)} sx={{ minWidth: 170 }}>
          <MenuItem value="">{t("dataModels.conceptual.allContext")}</MenuItem>
          {[...new Set((data.context_refs ?? []).map((c) => c.card?.type).filter((v): v is string => !!v))].map((key) => <MenuItem key={key} value={key}>{types.find((ct) => ct.key === key) ? typeLabel(types.find((ct) => ct.key === key)!) : key}</MenuItem>)}
        </TextField>}
      </Stack>
      <Box ref={setHost} data-testid="dm-conceptual-body" sx={{ display: "flex", flex: 1, minHeight: 0, position: "relative" }}>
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
                  <Button disabled={readOnly} onClick={() => requestAction(() => void addConcept())}>
                    {t("dataModels.conceptual.newConcept")}
                  </Button>
                </Stack>
              )}
            </Stack>
          )}
          <ErdCanvas
            nodes={nodes}
            edges={edges}
            nodeTypes={NODE_TYPES}
            edgeTypes={EDGE_TYPES}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onNodeDragStop={onNodeDragStop}
            onNodeClick={(_, n) =>
              { select({ kind: n.type === "dmContext" ? "context" : n.type === "dmGroup" ? "group" : "concept", id: n.id }); }
            }
            onEdgeClick={(_, e) => select({ kind: "relationship", id: e.id })}
            onEdgeDoubleClick={(_, e) => { if (!readOnly) requestAction(() => setRelationshipEdit(e.id)); }}
            onPaneClick={() => requestAction(() => { setSelected(null); if (layout.inspector.mode === "overlay") setPanelOpen(false); })}
            deleteKeyCode={null}
            nodesConnectable={false}
            nodesDraggable={canLayout}
          />
        </Box>
        <WorkspaceSidePanel side="end" mode={layout.inspector.mode} open={panelOpen} width={layout.inspector.width} minWidth={260} maxWidth={layout.inspector.maxWidth} title={t("dataModels.conceptual.inspector")} openLabel={t("dataModels.showPanel")} closeLabel={t("dataModels.hidePanel")} resizeLabel={t("dataModels.conceptual.resizeInspector")} onOpen={() => setPanelOpen(true)} onClose={() => setPanelOpen(false)} onResize={setPanelWidth} onCommit={setPanelWidth} testId="dm-conceptual-panel">
          <Box sx={{ p: 2, overflow: "auto" }}>
            {(!selected || selected.kind === "relationship") && <SelectionDetails content={data} selected={selected} />}
            {selected && selected.kind !== "relationship" && <ConceptualInspector modelId={modelId} onDirtyChange={setDirty} editorRef={editorRef} key={`${selected.kind}:${selected.id}`} content={data} selected={selected} roles={roles.data} readOnly={readOnly} onAddRelationship={() => requestAction(() => setRelationshipEdit(null))} onSelectRelationship={(id) => select({ kind: "relationship", id })} onRun={async (ops) => !!(await run(ops))} />}
            {selected?.kind === "relationship" && <Button disabled={readOnly} onClick={() => setRelationshipEdit(selected.id)}>{t("dataModels.conceptual.editRelationship")}</Button>}
            {selected && canEdit && (
              <>
                <Divider sx={{ my: 2 }} />
                <Button
                  color="error"
                  disabled={readOnly}
                  startIcon={<MaterialSymbol icon="delete" size={18} />}
                  onClick={() => requestAction(() => void remove())}
                >
                  {t(`dataModels.conceptual.remove.${selected.kind}`)}
                </Button>
              </>
            )}
          </Box>
        </WorkspaceSidePanel>
      </Box>
      {relationshipEdit !== undefined && <ConceptRelationshipDialog content={data} initialSource={selected?.kind === "concept" ? `entity:${selected.id}` : selected?.kind === "context" ? `context:${selected.id}` : ""} existing={data.concept_relationships?.find((r) => r.id === relationshipEdit) ?? null} onClose={() => setRelationshipEdit(undefined)} onApply={async (ops) => !!(await run(ops))} />}
      {comparing && <InventoryComparisonPanel modelId={modelId} content={data} readOnly={readOnly} onClose={() => setComparing(false)} onRun={async (ops) => !!(await run(ops))} />}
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
        `${endName(r.source_entity_id, r.source_context_id)} ${r.directed ? "→" : "—"} ${endName(r.target_entity_id, r.target_context_id)}`,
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
