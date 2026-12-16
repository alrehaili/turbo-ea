/**
 * The Level 1 workspace (plan §5.2, WP-B3): concepts, business context and
 * groups on one canvas, with the relationships the architect saved (G1-1).
 *
 * Adding from the inventory opens the shared card picker, then the discovery
 * preview; what the architect keeps is ONE command, so one Undo takes it back.
 * Layout goes to the view, never into semantics. No key, attribute or FK tool
 * exists here — a conceptual model has none.
 *
 * Editing dialogs and inspectors, the inventory comparison and groups'
 * editing are WP-D; this body shows the selection read-only and can remove it.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Divider from "@mui/material/Divider";
import FormControlLabel from "@mui/material/FormControlLabel";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import Typography from "@mui/material/Typography";
import { useEdgesState, useNodesState, useReactFlow, type Edge, type EdgeTypes, type Node, type NodeTypes } from "@xyflow/react";
import CardMultiPicker from "@/components/CardMultiPicker";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useRelationLabel, useTypeLabel } from "@/hooks/useResolveLabel";
import type { DmContent, DmRoles } from "@/types";
import ErdCanvas from "../ErdCanvas";
import { autoLayout, placeBeside, type Rect } from "../erdLayout";
import WorkspaceFrame, { ToolButton, ToolbarDivider, WorkspaceGate } from "../workspace/WorkspaceFrame";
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

const NODE_TYPES: NodeTypes = { dmConcept: ConceptNode, dmContext: ContextNode, dmGroup: GroupNode };
const EDGE_TYPES: EdgeTypes = { dmSemantic: SemanticEdge };
const PANEL_WIDTH = 320;

type Selected = { kind: "concept" | "context" | "group" | "relationship"; id: string } | null;

const conceptSize = { width: CONCEPT_WIDTH, height: CONCEPT_HEIGHT };
const contextSize = { width: CONTEXT_WIDTH, height: CONTEXT_HEIGHT };

export default function ConceptualWorkspaceBody({ session }: { session: ModelSession }) {
  const { t } = useTranslation("diagrams");
  const { modelId, content, view, canEdit, canLayout, readOnly, run, patchView } = session;
  const flow = useReactFlow();
  const [selected, setSelected] = useState<Selected>(null);
  const [showContext, setShowContext] = useState(true);
  const [panelOpen, setPanelOpen] = useState(true);
  const [picking, setPicking] = useState(false);
  const [discoverIds, setDiscoverIds] = useState<string[] | null>(null);
  const roles = useApiQuery<DmRoles>("/data-models/roles");
  const pickTypes = useMemo(
    () => (roles.data ? [...roles.data.concept_types, ...roles.data.context_types] : []),
    [roles.data],
  );

  const projection = useMemo(
    () =>
      content.data && view
        ? projectConceptual(content.data, view, { showContext, selectedId: selected?.id ?? null })
        : null,
    [content.data, view, showContext, selected],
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
    const contexts = showContext ? data.context_refs ?? [] : [];
    const boxes = [
      ...data.entities.map((e) => ({ id: e.id, size: conceptSize })),
      ...contexts.map((c) => ({ id: c.id, size: contextSize })),
    ];
    const links = (data.concept_relationships ?? []).map((r) => ({
      parent: (r.target_entity_id ?? r.target_context_id)!,
      child: (r.source_entity_id ?? r.source_context_id)!,
    }));
    const positions = autoLayout(boxes, links, { x: 0, y: 0 });
    await patchView(Object.fromEntries(boxes.map((b) => [b.id, { ...positions[b.id], collapsed: false }])));
    fitSoon();
  };

  const onNodeDragStop = (_: unknown, node: Node) => {
    if (!canLayout || (node.type !== "dmConcept" && node.type !== "dmContext")) return;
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
      <ToolButton
        label={t("dataModels.conceptual.newConcept")}
        icon="add_box"
        disabled={readOnly}
        onClick={() => void addConcept()}
      />
      <ToolButton
        label={t("dataModels.conceptual.addFromInventory")}
        icon="inventory_2"
        disabled={readOnly || pickTypes.length === 0}
        onClick={() => setPicking(true)}
      />
      <ToolbarDivider />
      <ToolButton label={t("dataModels.zoomIn")} icon="zoom_in" onClick={() => void flow.zoomIn({ duration: 200 })} />
      <ToolButton label={t("dataModels.zoomOut")} icon="zoom_out" onClick={() => void flow.zoomOut({ duration: 200 })} />
      <ToolButton label={t("dataModels.fitView")} icon="fit_screen" onClick={() => void flow.fitView({ padding: 0.15, duration: 300 })} />
      <ToolButton
        label={t("dataModels.autoArrange")}
        hint={t("dataModels.autoArrangeHint")}
        icon="auto_awesome_mosaic"
        disabled={!canLayout || data.entities.length + (data.context_refs?.length ?? 0) < 2}
        onClick={() => void autoArrange()}
      />
      <ToolbarDivider />
      <FormControlLabel
        sx={{ ml: 0.5, mr: 1 }}
        control={<Switch size="small" checked={showContext} onChange={(e) => setShowContext(e.target.checked)} />}
        label={<Typography variant="body2">{t("dataModels.conceptual.showContext")}</Typography>}
      />
      <ToolButton label={t("dataModels.validate")} icon="rule" onClick={session.validate} />
      <Box sx={{ flex: 1 }} />
      <ToolButton
        label={panelOpen ? t("dataModels.hidePanel") : t("dataModels.showPanel")}
        icon="view_sidebar"
        onClick={() => setPanelOpen(!panelOpen)}
      />
    </>
  );

  return (
    <WorkspaceFrame session={session} tools={tools}>
      <Box data-testid="dm-conceptual-body" sx={{ display: "flex", flex: 1, minHeight: 0 }}>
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
                  <Button variant="contained" disabled={readOnly || pickTypes.length === 0} onClick={() => setPicking(true)}>
                    {t("dataModels.conceptual.addFromInventory")}
                  </Button>
                  <Button disabled={readOnly} onClick={() => void addConcept()}>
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
              setSelected({ kind: n.type === "dmContext" ? "context" : n.type === "dmGroup" ? "group" : "concept", id: n.id })
            }
            onEdgeClick={(_, e) => setSelected({ kind: "relationship", id: e.id })}
            onPaneClick={() => setSelected(null)}
            deleteKeyCode={null}
            nodesConnectable={false}
            nodesDraggable={canLayout}
          />
        </Box>
        {panelOpen && (
          <Box
            data-testid="dm-conceptual-panel"
            sx={{ width: PANEL_WIDTH, flexShrink: 0, borderInlineStart: 1, borderColor: "divider", overflow: "auto", p: 2 }}
          >
            <SelectionDetails content={data} selected={selected} />
            {selected && canEdit && (
              <>
                <Divider sx={{ my: 2 }} />
                <Button
                  color="error"
                  disabled={readOnly}
                  startIcon={<MaterialSymbol icon="delete" size={18} />}
                  onClick={() => void remove()}
                >
                  {t(`dataModels.conceptual.remove.${selected.kind}`)}
                </Button>
              </>
            )}
          </Box>
        )}
      </Box>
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
        {value}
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
        {row(t("dataModels.conceptual.members"), String(members))}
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
