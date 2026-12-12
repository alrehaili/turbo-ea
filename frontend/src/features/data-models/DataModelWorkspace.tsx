/**
 * Data Model Designer — isolated POC workspace.
 *
 * Semantics come from the server's command API; the canvas is a React Flow
 * projection of (semantic content + one view's layout). Layout edits go to the
 * view endpoint and never touch semantics; every semantic edit is a command
 * carrying ``expected_revision`` and an idempotency key, and its server-built
 * inverse feeds undo.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link as RouterLink, useParams } from "react-router";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Divider from "@mui/material/Divider";
import IconButton from "@mui/material/IconButton";
import LinearProgress from "@mui/material/LinearProgress";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemText from "@mui/material/ListItemText";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  useUpdateNodeInternals,
  type Connection,
  type Node,
  ConnectionMode,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import MaterialSymbol from "@/components/MaterialSymbol";
import { api, ApiError } from "@/api/client";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useAuthContext } from "@/hooks/AuthContext";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import type { DmCommandResult, DmContent, DmFinding, DmModelDetail, DmOp, DmView } from "@/types";
import CrowsFootEdge from "./CrowsFootEdge";
import EntityEditor from "./EntityEditor";
import EntityNode, { entityNodeCallbacks } from "./EntityNode";
import ImportFromInventoryDialog from "./ImportFromInventoryDialog";
import { type ImportPlan } from "./inventoryImport";
import PanelResizer from "./PanelResizer";
import { readPanelOpen, readPanelWidth, writePanelOpen, writePanelWidth } from "./panelPrefs";
import { autoLayout, estimateSize, freeSpot as findFreeSpot, placeBeside, type Rect, type Size } from "./erdLayout";
import RelationshipDialog, { type RelationshipDraft } from "./RelationshipDialog";
import { ENTITY_WIDTH, project, type EntityNodeData } from "./erdProjection";

const nodeTypes = { dmEntity: EntityNode };
const edgeTypes = { dmRelationship: CrowsFootEdge };
const UNDO_LIMIT = 100;

function errorCode(err: unknown): string | undefined {
  if (err instanceof ApiError && err.detail && typeof err.detail === "object") {
    return (err.detail as { code?: string }).code;
  }
  return undefined;
}

function errorText(err: unknown): string {
  if (err instanceof ApiError && err.detail && typeof err.detail === "object") {
    const d = err.detail as { message?: string; findings?: DmFinding[] };
    const first = d.findings?.find((f) => f.severity === "error");
    return first ? `${d.message ?? ""} — ${first.message}` : (d.message ?? err.message);
  }
  return err instanceof Error ? err.message : String(err);
}

function Workspace({ modelId }: { modelId: string }) {
  const { t, i18n } = useTranslation("diagrams");
  const { user } = useAuthContext();
  const perms = user?.permissions ?? {};
  const canEdit = !!(perms["*"] || perms["data_models.edit"]);
  const canPublish = !!(perms["*"] || perms["data_models.publish"]);

  const [detailKey, setDetailKey] = useState(0);
  const detail = useApiQuery<DmModelDetail>(`/data-models/${modelId}`, { refetchKey: detailKey });
  const [viewId, setViewId] = useState<string | null>(null);
  const [view, setView] = useState<DmView | null>(null);
  useEffect(() => {
    const views = detail.data?.views ?? [];
    const v = views.find((x) => x.id === viewId) ?? views[0];
    if (v) {
      setViewId(v.id);
      // A model reload sent before a layout save can answer after it. Its copy
      // of the view is then older than the one the save returned; taking it
      // would drop the boxes just placed (an import showed an empty canvas)
      // and make the next save conflict. Keep whichever copy is newer.
      setView((cur) => (cur && cur.id === v.id && cur.view_revision > v.view_revision ? cur : v));
    }
  }, [detail.data, viewId]);

  const [contentKey, setContentKey] = useState(0);
  const content = useApiQuery<DmContent>(viewId ? `/data-models/${modelId}/content?view_id=${viewId}` : null, {
    refetchKey: contentKey,
  });
  const reload = useCallback(() => {
    setContentKey((k) => k + 1);
    setDetailKey((k) => k + 1);
  }, []);

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ severity: "error" | "warning" | "success"; text: string } | null>(null);
  const [undo, setUndo] = useState<DmOp[][]>([]);
  const [redo, setRedo] = useState<DmOp[][]>([]);
  const [selectedEntity, setSelectedEntity] = useState<string | null>(null);
  const [selectedRel, setSelectedRel] = useState<string | null>(null);
  const [relDraft, setRelDraft] = useState<RelationshipDraft | null>(null);
  const [findings, setFindings] = useState<DmFinding[] | null>(null);
  const [importing, setImporting] = useState(false);
  const [panelOpen, setPanelOpen] = useState(readPanelOpen);
  const [panelWidth, setPanelWidth] = useState(readPanelWidth);
  const togglePanel = () => {
    writePanelOpen(!panelOpen);
    setPanelOpen(!panelOpen);
  };

  const canvasRef = useRef<HTMLDivElement>(null);
  const flow = useReactFlow();

  /** A box's size: as React Flow measured it, else estimated from its rows. */
  const sizeOf = useCallback(
    (entityId: string): Size => {
      const measured = flow.getNode(entityId)?.measured;
      if (measured?.width && measured.height) return { width: measured.width, height: measured.height };
      const rows = (content.data?.attributes ?? []).filter((a) => a.entity_id === entityId).length;
      return estimateSize(rows, view?.elements[entityId]?.collapsed ?? false);
    },
    [flow, content.data, view],
  );

  /** Every box placed on the view, as a rectangle. */
  const placedRects = useCallback(
    (): Rect[] => Object.entries(view?.elements ?? {}).map(([id, el]) => ({ x: el.x, y: el.y, ...sizeOf(id) })),
    [view, sizeOf],
  );

  /** The point in the middle of what the canvas shows now, a third of the way down. */
  const viewCentre = useCallback(() => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const centre = rect
      ? flow.screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 3 })
      : { x: 0, y: 0 };
    return { x: Math.round(centre.x - ENTITY_WIDTH / 2), y: Math.round(centre.y) };
  }, [flow]);

  /**
   * Where one newly placed entity goes: where you are looking, moved down past
   * any box in the way by that box's real height, so it never lands on top.
   */
  const freeSpot = useCallback(
    (entityId: string) => findFreeSpot(placedRects(), sizeOf(entityId), viewCentre()),
    [placedRects, sizeOf, viewCentre],
  );

  /** Show the whole view once React Flow has drawn the boxes just placed. */
  const fitSoon = useCallback(() => {
    window.setTimeout(() => void flow.fitView({ padding: 0.15, duration: 300 }), 50);
  }, [flow]);

  const readOnly = !canEdit || detail.data?.status === "archived" || busy;

  /** Send one command. ``record`` says which stack receives the inverse. */
  const run = useCallback(
    async (ops: DmOp[], record: "undo" | "redo" | "fresh" = "fresh"): Promise<DmCommandResult | null> => {
      if (!content.data || ops.length === 0) return null;
      setBusy(true);
      try {
        const res = await api.post<DmCommandResult>(`/data-models/${modelId}/commands`, {
          expected_revision: content.data.revision,
          idempotency_key: crypto.randomUUID(),
          ops,
        });
        if (record === "redo") setRedo((r) => [...r, res.inverse_ops].slice(-UNDO_LIMIT));
        else {
          setUndo((u) => [...u, res.inverse_ops].slice(-UNDO_LIMIT));
          if (record === "fresh") setRedo([]);
        }
        setMessage(null);
        reload();
        return res;
      } catch (err) {
        if (errorCode(err) === "DM_REVISION_CONFLICT") {
          // Someone else changed the model: our inverses no longer apply.
          setUndo([]);
          setRedo([]);
          setMessage({ severity: "warning", text: t("dataModels.conflict") });
          reload();
        } else setMessage({ severity: "error", text: errorText(err) });
        return null;
      } finally {
        setBusy(false);
      }
    },
    [content.data, modelId, reload, t],
  );

  const doUndo = () => {
    const ops = undo[undo.length - 1];
    if (!ops) return;
    setUndo((u) => u.slice(0, -1));
    void run(ops, "redo");
  };
  const doRedo = () => {
    const ops = redo[redo.length - 1];
    if (!ops) return;
    setRedo((r) => r.slice(0, -1));
    void run(ops, "undo");
  };

  const contentRef = useRef(content.data);
  contentRef.current = content.data;

  /** Layout-only change: never a semantic command, never in the undo stack. */
  const patchView = useCallback(
    async (elements: Record<string, { x: number; y: number; collapsed: boolean } | null>) => {
      if (!view) return;
      try {
        const next = await api.patch<DmView>(`/data-models/${modelId}/views/${view.id}`, {
          expected_view_revision: view.view_revision,
          elements,
        });
        setView(next);
        // The server sends only the entities placed on the view. A box just
        // placed for an entity the loaded content does not hold (a new one from
        // an import or Add entity, read before it was placed; one shown from a
        // search) has nothing to draw until the content is read again.
        const known = new Set((contentRef.current?.entities ?? []).map((e) => e.id));
        if (Object.entries(elements).some(([id, el]) => el && !known.has(id))) setContentKey((k) => k + 1);
      } catch (err) {
        setMessage({ severity: "warning", text: errorCode(err) === "DM_VIEW_CONFLICT" ? t("dataModels.viewConflict") : errorText(err) });
        setDetailKey((k) => k + 1);
      }
    },
    [modelId, t, view],
  );

  const projection = useMemo(
    () => (content.data && view ? project(content.data, view, { selectedRelationshipId: selectedRel }) : null),
    [content.data, view, selectedRel],
  );
  const [nodes, setNodes, onNodesChange] = useNodesState<Node<EntityNodeData>>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState(projection?.edges ?? []);
  useEffect(() => {
    if (!projection) return;
    setNodes(projection.nodes);
    setEdges(projection.edges);
  }, [projection, setNodes, setEdges]);

  // A box's connection dots belong to its rows. When a command adds, removes
  // or reorders rows (a new FK column from a relationship, say), React Flow
  // still holds the old dot positions and drops any line that ends on a dot
  // it has not measured: the new relationship stayed invisible until a
  // reload. Re-measure exactly the boxes whose rows changed, after they render.
  const updateNodeInternals = useUpdateNodeInternals();
  const handleLayout = useRef(new Map<string, string>());
  useEffect(() => {
    const changed: string[] = [];
    const seen = new Map<string, string>();
    for (const n of nodes) {
      const key = n.data.collapsed ? "collapsed" : n.data.rows.map((r) => r.attribute.id).join(",");
      seen.set(n.id, key);
      const before = handleLayout.current.get(n.id);
      if (before !== undefined && before !== key) changed.push(n.id);
    }
    handleLayout.current = seen;
    if (changed.length) updateNodeInternals(changed);
  }, [nodes, updateNodeInternals]);

  useEffect(() => {
    entityNodeCallbacks.onToggleCollapse = (entityId) => {
      const el = view?.elements[entityId];
      if (el && canEdit) void patchView({ [entityId]: { ...el, collapsed: !el.collapsed } });
    };
    return () => {
      entityNodeCallbacks.onToggleCollapse = undefined;
    };
  }, [view, patchView, canEdit]);

  const onNodeDragStop = (_: unknown, node: Node<EntityNodeData>) => {
    if (!canEdit) return;
    const prev = view?.elements[node.id];
    const pos = { x: Math.round(node.position.x), y: Math.round(node.position.y) };
    // Dragging a stub places the far-end entity in this view.
    void patchView({ [node.id]: { ...pos, collapsed: prev?.collapsed ?? false } });
  };

  const onConnect = (c: Connection) => {
    if (!canEdit || !c.source || c.source === c.target) return;
    setRelDraft({
      childEntityId: c.source,
      parentEntityId: c.target ?? undefined,
      childAttributeId: c.sourceHandle?.split(":")[0],
    });
  };

  const addEntity = async () => {
    const id = crypto.randomUUID();
    const n = (content.data?.entities.length ?? 0) + 1;
    const res = await run([{ op: "entity.create", id, name: t("dataModels.newEntityName", { n }) }]);
    if (res) {
      await patchView({ [id]: { ...freeSpot(id), collapsed: false } });
      setSelectedEntity(id);
    }
  };

  /**
   * One command for the whole import, then place the new entities beside the
   * boxes already there, each row of the grid as tall as its tallest box.
   */
  const importCards = async (plan: ImportPlan) => {
    const res = await run(plan.ops);
    if (!res) return false;
    // The new entities are not in `content` yet: size them from the plan.
    const sizes = plan.entityIds.map((id) =>
      estimateSize(plan.ops.filter((o) => o.op === "attribute.create" && o.entity_id === id).length, false),
    );
    const spots = placeBeside(placedRects(), sizes, viewCentre());
    await patchView(Object.fromEntries(plan.entityIds.map((id, n) => [id, { ...spots[n], collapsed: false }])));
    if (plan.entityIds[0]) setSelectedEntity(plan.entityIds[0]);
    fitSoon();
    return true;
  };

  /** Re-arrange every box on this view so none overlaps. Layout only: not undoable as a command. */
  const autoArrange = async () => {
    const placedIds = Object.keys(view?.elements ?? {});
    const positions = autoLayout(
      placedIds.map((id) => ({ id, size: sizeOf(id) })),
      (content.data?.relationships ?? []).map((r) => ({ parent: r.parent_entity_id, child: r.child_entity_id })),
      { x: 0, y: 0 },
    );
    await patchView(
      Object.fromEntries(
        placedIds.map((id) => [id, { ...positions[id], collapsed: view?.elements[id]?.collapsed ?? false }]),
      ),
    );
    fitSoon();
  };

  const validate = async () => {
    try {
      const res = await api.post<{ findings: DmFinding[] }>(`/data-models/${modelId}/validate`, {});
      setFindings(res.findings);
    } catch (err) {
      setMessage({ severity: "error", text: errorText(err) });
    }
  };

  const publish = async () => {
    try {
      const res = await api.post<{ number: number }>(`/data-models/${modelId}/publish`, {});
      setMessage({ severity: "success", text: t("dataModels.published", { number: res.number }) });
      setDetailKey((k) => k + 1);
    } catch (err) {
      const d = err instanceof ApiError ? (err.detail as { findings?: DmFinding[] }) : undefined;
      if (d?.findings) setFindings(d.findings);
      setMessage({ severity: "error", text: errorText(err) });
    }
  };

  // Entity rail: placed + stub entities from the view slice, plus server search.
  const [q, setQ] = useState("");
  const [debouncedQ] = useDebouncedValue(q, 300);
  const search = useApiQuery<{ kind: string; id: string; name: string }[]>(
    debouncedQ.trim() ? `/data-models/${modelId}/search?q=${encodeURIComponent(debouncedQ.trim())}` : null,
  );
  const railEntities = useMemo(() => {
    const local = (content.data?.entities ?? []).map((e) => ({ id: e.id, name: e.name }));
    const needle = q.trim().toLowerCase();
    const filtered = needle ? local.filter((e) => e.name.toLowerCase().includes(needle)) : local;
    const seen = new Set(filtered.map((e) => e.id));
    const remote = (search.data ?? []).filter((r) => r.kind === "entity" && !seen.has(r.id));
    const byName = (a: { name: string }, b: { name: string }) =>
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
    return [...filtered.sort(byName), ...remote.map((r) => ({ id: r.id, name: r.name })).sort(byName)];
  }, [content.data, q, search.data]);

  // With an entity selected, list only the relationships it takes part in.
  const focusEntity = content.data?.entities.find((e) => e.id === selectedEntity) ?? null;
  const relationships = (content.data?.relationships ?? []).filter(
    (r) => !focusEntity || r.parent_entity_id === focusEntity.id || r.child_entity_id === focusEntity.id,
  );
  if (detail.error) {
    // A model id that no longer exists (deleted, or a reset database behind a
    // bookmarked or restored link) gets a way back, not a bare error.
    const gone = detail.error instanceof ApiError && detail.error.status === 404;
    return (
      <Alert
        severity={gone ? "warning" : "error"}
        action={
          <Button component={RouterLink} to="/data-models" color="inherit" size="small">
            {t("dataModels.backToList")}
          </Button>
        }
      >
        {gone ? t("dataModels.modelGone") : errorText(detail.error)}
      </Alert>
    );
  }
  if (!detail.data || !content.data || !view) return <LinearProgress />;
  const placed = view.elements;

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        // Fill the window under the app bar; cancel the page padding like the diagram editor.
        height: "calc(100vh - 64px)",
        "@supports (height: 100dvh)": { height: "calc(100dvh - 64px)" },
        m: { xs: -1.5, sm: -3 },
        overflow: "hidden",
      }}
    >
      <Stack direction="row" spacing={1} alignItems="center" sx={{ px: 2, py: 1, borderBottom: 1, borderColor: "divider" }}>
        <MaterialSymbol icon="schema" size={22} />
        <Typography variant="h6" dir="auto" noWrap sx={{ maxWidth: 360 }}>
          {detail.data.name}
        </Typography>
        <Chip size="small" label={t(`dataModels.kind.${detail.data.kind}`)} />
        <Chip size="small" variant="outlined" label={t("dataModels.revision", { n: content.data.revision })} />
        <Chip size="small" color="warning" variant="outlined" label={t("dataModels.pocBadge")} />
        <Box sx={{ flex: 1 }} />
        <TextField
          select
          size="small"
          label={t("dataModels.view")}
          value={view.id}
          onChange={(e) => setViewId(e.target.value)}
          sx={{ minWidth: 160 }}
        >
          {detail.data.views.map((v) => (
            <MenuItem key={v.id} value={v.id}>
              {v.name}
            </MenuItem>
          ))}
        </TextField>
        <Tooltip title={t("dataModels.undo")}>
          <span>
            <IconButton aria-label={t("dataModels.undo")} disabled={readOnly || undo.length === 0} onClick={doUndo}>
              <MaterialSymbol icon="undo" size={20} />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title={t("dataModels.redo")}>
          <span>
            <IconButton aria-label={t("dataModels.redo")} disabled={readOnly || redo.length === 0} onClick={doRedo}>
              <MaterialSymbol icon="redo" size={20} />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title={t("dataModels.autoArrangeHint")}>
          <span>
            <Button
              disabled={readOnly || Object.keys(placed).length < 2}
              startIcon={<MaterialSymbol icon="auto_awesome_mosaic" size={18} />}
              onClick={autoArrange}
            >
              {t("dataModels.autoArrange")}
            </Button>
          </span>
        </Tooltip>
        <Button disabled={readOnly} startIcon={<MaterialSymbol icon="add" size={18} />} onClick={addEntity}>
          {t("dataModels.addEntity")}
        </Button>
        <Button disabled={readOnly} startIcon={<MaterialSymbol icon="input" size={18} />} onClick={() => setImporting(true)}>
          {t("dataModels.importFromInventory")}
        </Button>
        <Button onClick={validate} startIcon={<MaterialSymbol icon="rule" size={18} />}>
          {t("dataModels.validate")}
        </Button>
        <Tooltip title={panelOpen ? t("dataModels.hidePanel") : t("dataModels.showPanel")}>
          <IconButton
            aria-label={panelOpen ? t("dataModels.hidePanel") : t("dataModels.showPanel")}
            aria-pressed={panelOpen}
            color={panelOpen ? "primary" : "default"}
            onClick={togglePanel}
          >
            <MaterialSymbol icon="view_sidebar" size={20} />
          </IconButton>
        </Tooltip>
        {canPublish && (
          <Button variant="contained" onClick={publish} startIcon={<MaterialSymbol icon="publish" size={18} />}>
            {t("dataModels.publish")}
          </Button>
        )}
      </Stack>
      {busy && <LinearProgress />}
      {message && (
        <Alert severity={message.severity} onClose={() => setMessage(null)} sx={{ borderRadius: 0 }}>
          {message.text}
        </Alert>
      )}
      <Box sx={{ display: "flex", flex: 1, minHeight: 0 }}>
        <Box sx={{ width: 220, flexShrink: 0, borderInlineEnd: 1, borderColor: "divider", display: "flex", flexDirection: "column" }}>
          <TextField
            size="small"
            sx={{ m: 1 }}
            label={t("dataModels.findEntity")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <List dense sx={{ overflow: "auto", flex: 1 }} aria-label={t("dataModels.entities")}>
            {railEntities.map((e) => (
              <ListItemButton key={e.id} selected={e.id === selectedEntity} onClick={() => setSelectedEntity(e.id)}>
                <ListItemText primary={e.name} slotProps={{ primary: { dir: "auto", noWrap: true } }} />
                {canEdit && (
                  <Tooltip title={placed[e.id] ? t("dataModels.removeFromView") : t("dataModels.showInView")}>
                    <IconButton
                      size="small"
                      edge="end"
                      aria-label={placed[e.id] ? t("dataModels.removeFromView") : t("dataModels.showInView")}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        void patchView({ [e.id]: placed[e.id] ? null : { ...freeSpot(e.id), collapsed: false } });
                      }}
                    >
                      <MaterialSymbol icon={placed[e.id] ? "visibility_off" : "visibility"} size={16} />
                    </IconButton>
                  </Tooltip>
                )}
              </ListItemButton>
            ))}
          </List>
        </Box>
        {/* The canvas is a geometric surface: keep it LTR; text inside nodes uses dir="auto". */}
        <Box ref={canvasRef} sx={{ flex: 1, minWidth: 0, position: "relative" }} dir="ltr">
          {content.data.entities.length === 0 && (
            // An empty model starts from the inventory: offer the import here,
            // not only in the toolbar. The panel follows the page's direction.
            <Box
              dir={i18n.dir()}
              data-testid="dm-empty-model"
              sx={{
                position: "absolute",
                inset: 0,
                zIndex: 5,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                pointerEvents: "none",
              }}
            >
              <Stack spacing={1.5} alignItems="center" sx={{ maxWidth: 420, textAlign: "center", pointerEvents: "auto" }}>
                <MaterialSymbol icon="table_view" size={40} />
                <Typography variant="h6">{t("dataModels.emptyModelTitle")}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {canEdit ? t("dataModels.emptyModelHint") : t("dataModels.emptyModelReadOnly")}
                </Typography>
                {canEdit && (
                  <Stack direction="row" spacing={1}>
                    <Button
                      variant="contained"
                      disabled={readOnly}
                      startIcon={<MaterialSymbol icon="input" size={18} />}
                      onClick={() => setImporting(true)}
                    >
                      {t("dataModels.importFromInventory")}
                    </Button>
                    <Button disabled={readOnly} startIcon={<MaterialSymbol icon="add" size={18} />} onClick={addEntity}>
                      {t("dataModels.addEntity")}
                    </Button>
                  </Stack>
                )}
              </Stack>
            </Box>
          )}
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onNodeDragStop={onNodeDragStop}
            onConnect={onConnect}
            onNodeClick={(_, n) => {
              setSelectedEntity(n.id);
              setSelectedRel(null);
            }}
            onEdgeClick={(_, e) => setSelectedRel(e.id)}
            onPaneClick={() => setSelectedRel(null)}
            nodesConnectable={canEdit}
            connectionMode={ConnectionMode.Loose}
            nodesDraggable={canEdit}
            onlyRenderVisibleElements
            minZoom={0.1}
            fitView
          >
            <Background />
            <Controls />
            <MiniMap pannable zoomable />
          </ReactFlow>
        </Box>
        {panelOpen && <PanelResizer width={panelWidth} onResize={setPanelWidth} onCommit={writePanelWidth} />}
        <Box
          data-testid="dm-side-panel"
          sx={{ width: panelWidth, flexShrink: 0, overflow: "auto", display: panelOpen ? "block" : "none" }}
        >
          {selectedEntity && content.data.entities.some((e) => e.id === selectedEntity) ? (
            <EntityEditor
              content={content.data}
              entityId={selectedEntity}
              readOnly={readOnly}
              onRun={(ops) => void run(ops)}
              onAddRelationship={(childEntityId) => setRelDraft({ childEntityId })}
            />
          ) : (
            <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
              {t("dataModels.selectEntity")}
            </Typography>
          )}
          <Divider />
          {/* Accessible alternative to the drawn notation: every relationship in words. */}
          <Typography variant="overline" sx={{ px: 1.5 }}>
            {focusEntity ? t("dataModels.relationshipsOf", { name: focusEntity.name }) : t("dataModels.relationships")}
          </Typography>
          <List dense aria-label={t("dataModels.relationships")}>
            {relationships.map((r) => (
              <ListItemButton key={r.id} selected={r.id === selectedRel} onClick={() => setSelectedRel(r.id)}>
                <ListItemText
                  primary={r.name}
                  secondary={content.data!.descriptions[r.id]}
                  slotProps={{ primary: { dir: "auto" }, secondary: { dir: "auto" } }}
                />
                {canEdit && (
                  <IconButton
                    size="small"
                    edge="end"
                    disabled={readOnly}
                    aria-label={t("dataModels.deleteRelationship")}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      void run([{ op: "relationship.delete", id: r.id }]);
                    }}
                  >
                    <MaterialSymbol icon="delete" size={16} />
                  </IconButton>
                )}
              </ListItemButton>
            ))}
          </List>
        </Box>
      </Box>

      {relDraft && (
        <RelationshipDialog
          key={`${relDraft.childEntityId}:${relDraft.parentEntityId ?? ""}:${relDraft.childAttributeId ?? ""}`}
          open
          content={content.data}
          draft={relDraft}
          onClose={() => setRelDraft(null)}
          onApply={async (ops) => {
            const res = await run(ops);
            if (res) setRelDraft(null);
          }}
        />
      )}

      <ImportFromInventoryDialog
        open={importing}
        modelId={modelId}
        content={content.data}
        onClose={() => setImporting(false)}
        onApply={importCards}
      />

      <Dialog open={findings !== null} onClose={() => setFindings(null)} maxWidth="md" fullWidth>
        <DialogTitle>{t("dataModels.findings")}</DialogTitle>
        <DialogContent>
          {findings?.length === 0 && <Alert severity="success">{t("dataModels.noFindings")}</Alert>}
          <List dense>
            {findings?.map((f, i) => (
              <ListItemText
                key={`${f.code}-${i}`}
                primary={`${f.severity.toUpperCase()} · ${f.code}`}
                secondary={f.message}
                slotProps={{ primary: { color: f.severity === "error" ? "error" : "text.primary" } }}
              />
            ))}
          </List>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setFindings(null)}>{t("dataModels.close")}</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

export default function DataModelWorkspace() {
  const { id } = useParams<{ id: string }>();
  if (!id) return null;
  return (
    <ReactFlowProvider>
      <Workspace key={id} modelId={id} />
    </ReactFlowProvider>
  );
}
