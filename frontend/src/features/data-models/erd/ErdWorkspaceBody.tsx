/**
 * The entity-relationship workspace: the entity rail, the ERD canvas, the
 * entity and relationship editors and the inventory import. Logical and
 * physical models use it; it is the body every model kind used before Level 1
 * (moved out of ``DataModelWorkspace.tsx`` with no change in behaviour).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Divider from "@mui/material/Divider";
import IconButton from "@mui/material/IconButton";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemText from "@mui/material/ListItemText";
import Menu from "@mui/material/Menu";
import { useUnsavedChangesGuard } from "@/hooks/useUnsavedChangesGuard";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { useTheme } from "@mui/material/styles";
import {
  useEdgesState,
  useNodesState,
  useReactFlow,
  useUpdateNodeInternals,
  type Connection,
  type Node,
  ConnectionMode,
} from "@xyflow/react";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import EntityEditor from "../EntityEditor";
import { entityNodeCallbacks } from "../EntityNode";
import ErdCanvas from "../ErdCanvas";
import ImportFromInventoryDialog from "../ImportFromInventoryDialog";
import { type ImportPlan } from "../inventoryImport";
import PanelResizer from "../PanelResizer";
import {
  readConnectHintSeen,
  readPanelOpenChoice,
  readPanelWidth,
  writeConnectHintSeen,
  writePanelOpen,
  writePanelWidth,
} from "../panelPrefs";
import { autoLayout, estimateSize, freeSpot as findFreeSpot, placeBeside, type Rect, type Size } from "../erdLayout";
import RelationshipDialog, { type RelationshipDraft } from "../RelationshipDialog";
import { ENTITY_WIDTH, project, type EntityNodeData } from "../erdProjection";
import { useElementWidth } from "../useElementWidth";
import { workspaceLayout } from "../workspaceLayout";
import WorkspaceFrame, { ToolButton, WorkspaceGate } from "../workspace/WorkspaceFrame";
import { sessionReady, type ModelSession } from "../workspace/useModelSession";

/** Drag payload retained after removal of the unused canvas palette. */
const NEW_ENTITY_DRAG_TYPE = "application/x-turboea-dm-entity";

export default function ErdWorkspaceBody({ session }: { session: ModelSession }) {
  const { t, i18n } = useTranslation("diagrams");
  const theme = useTheme();
  const physical = session.detail.data?.kind === "physical";
  const label = (logical: string, physicalKey: string) => t(physical ? `dataModels.physicalUi.${physicalKey}` : `dataModels.${logical}`);
  const { modelId, content, view, canEdit, canLayout, readOnly, run, patchView, doUndo, doRedo } = session;
  const [selectedEntity, setSelectedEntity] = useState<string | null>(null);
  const [selectedRel, setSelectedRel] = useState<string | null>(null);
  const [relDraft, setRelDraft] = useState<RelationshipDraft | null>(null);
  const [importing, setImporting] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [moreAnchor, setMoreAnchor] = useState<HTMLElement | null>(null);
  const [expandedEditor, setExpandedEditor] = useState(false);
  const [railCollapsed, setRailCollapsed] = useState(false);
  useUnsavedChangesGuard(dirty, t("dataModels.erdEditing.leaveConfirm"));
  const pendingSave = useRef<Promise<boolean> | null>(null);
  const saveEdits = (ops: Parameters<typeof run>[0]) => {
    const task = (async () => {
      setSaveStatus("saving");
      const result = await run(ops);
      setSaveStatus(result ? "saved" : "error");
      return !!result;
    })();
    pendingSave.current = task;
    void task.finally(() => { if (pendingSave.current === task) pendingSave.current = null; });
    return task;
  };
  const canLeaveDraft = () => !dirty || window.confirm(t("dataModels.erdEditing.leaveConfirm"));
  // The columns beside the canvas take what the measured width allows
  // (workspaceLayout): docked while the canvas keeps its minimum, floating
  // over it past that. The panel follows the person's choice if they made
  // one; otherwise the inspector opens only when an entity is selected.
  const [panelChoice, setPanelChoice] = useState(readPanelOpenChoice);
  const [panelWidth, setPanelWidth] = useState(readPanelWidth);
  const [panelCommitted, setPanelCommitted] = useState(panelWidth);
  const [bodyEl, setBodyEl] = useState<HTMLDivElement | null>(null);
  const availableWidth = useElementWidth(bodyEl);
  const layout = workspaceLayout(availableWidth, expandedEditor ? (physical ? 760 : 700) : panelWidth, !railCollapsed);
  const panelOpen = panelChoice ?? (selectedEntity !== null);
  const panelFloats = layout.panel.mode === "overlay";
  const [railOpen, setRailOpen] = useState(false);
  const railFloats = layout.rail.mode === "overlay";
  const railShown = railFloats ? railOpen : !railCollapsed;
  const panelToggleRef = useRef<HTMLButtonElement>(null);
  const railToggleRef = useRef<HTMLButtonElement>(null);
  const togglePanel = () => {
    writePanelOpen(!panelOpen);
    setPanelChoice(!panelOpen);
    // Two floating columns would cover each other: opening one closes the other.
    if (!panelOpen && panelFloats && railFloats) setRailOpen(false);
  };
  const toggleRail = () => {
    if (!railFloats) { setRailCollapsed(!railCollapsed); return; }
    if (!railOpen && railFloats && panelFloats && panelOpen) setPanelChoice(false);
    setRailOpen(!railOpen);
  };
  // Where the panel floats, picking an entity brings its properties forward:
  // the floating list closes and the panel opens (not remembered as a choice).
  // A docked inspector also opens on selection.
  const focusPanelSoon = useRef(false);
  const selectEntity = async (id: string, from: "rail" | "canvas") => {
    const saving = pendingSave.current;
    if (!saving && (session.busy || session.syncing)) return;
    const saved = saving ? await saving : false;
    if (!saved && id !== selectedEntity && !canLeaveDraft()) return;
    setSelectedEntity(id);
    setSaveStatus("idle");
    setPanelChoice(true);
    if (!panelFloats) return;
    if (railFloats) setRailOpen(false);
    // From the list (often by keyboard) focus follows into the panel; a canvas
    // click keeps its focus on the canvas.
    if (from === "rail") focusPanelSoon.current = true;
  };
  const sidePanelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focusPanelSoon.current || !panelOpen) return;
    focusPanelSoon.current = false;
    sidePanelRef.current?.focus();
  });
  const commitPanelWidth = (width: number) => {
    writePanelWidth(width);
    setPanelCommitted(width);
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

  const fitNow = useCallback(() => void flow.fitView({ padding: 0.15, duration: 300 }), [flow]);

  /** Show the whole view once React Flow has drawn the boxes just placed. */
  const fitSoon = useCallback(() => {
    window.setTimeout(() => void flow.fitView({ padding: 0.15, duration: 300 }), 50);
  }, [flow]);

  // The canvas changed width (a column opened, closed, docked, floated or was
  // resized): show the whole diagram again once the change has settled.
  const canvasInsets = `${railFloats || !railShown ? 0 : layout.rail.width}|${
    panelOpen && !panelFloats ? Math.min(expandedEditor ? (physical ? 760 : 700) : panelCommitted, layout.panel.maxWidth) : 0
  }`;
  const lastInsets = useRef(canvasInsets);
  useEffect(() => {
    if (lastInsets.current === canvasInsets) return;
    lastInsets.current = canvasInsets;
    const timer = window.setTimeout(() => void flow.fitView({ padding: 0.15, duration: 300 }), 150);
    return () => window.clearTimeout(timer);
  }, [canvasInsets, flow]);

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
      if (el && canLayout) void patchView({ [entityId]: { ...el, collapsed: !el.collapsed } });
    };
    return () => {
      entityNodeCallbacks.onToggleCollapse = undefined;
    };
  }, [view, patchView, canLayout]);

  const onNodeDragStop = (_: unknown, node: Node<EntityNodeData>) => {
    if (!canLayout) return;
    const prev = view?.elements[node.id];
    const pos = { x: Math.round(node.position.x), y: Math.round(node.position.y) };
    // Dragging a stub places the far-end entity in this view.
    void patchView({ [node.id]: { ...pos, collapsed: prev?.collapsed ?? false } });
  };

  /** The box a connection is being drawn from, while the drag lasts. */
  const [connectingFrom, setConnectingFrom] = useState<string | null>(null);
  const [hintSeen, setHintSeen] = useState(readConnectHintSeen);
  const dismissHint = () => {
    writeConnectHintSeen();
    setHintSeen(true);
  };

  /** Open the relationship sheet on an existing relationship. */
  const editRelationship = (id: string) => {
    const rel = content.data?.relationships.find((r) => r.id === id);
    if (rel) setRelDraft({ childEntityId: rel.child_entity_id, relationshipId: rel.id });
  };

  const onConnect = (c: Connection) => {
    if (!canEdit || dirty || !c.source || c.source === c.target) return;
    setRelDraft({
      childEntityId: c.source,
      parentEntityId: c.target ?? undefined,
      childAttributeId: c.sourceHandle?.split(":")[0],
    });
  };

  /**
   * Create an entity and place it: at `dropAt` (a flow point, from a palette
   * drag) or where you are looking, moved down past any box in the way.
   */
  const addEntity = async (dropAt?: { x: number; y: number }) => {
    const id = crypto.randomUUID();
    const n = (content.data?.entities.length ?? 0) + 1;
    const res = await run([{ op: "entity.create", id, name: t(physical ? "dataModels.physicalUi.newTableName" : "dataModels.newEntityName", { n }) }]);
    if (res) {
      const spot = dropAt
        ? findFreeSpot(placedRects(), sizeOf(id), { x: Math.round(dropAt.x - ENTITY_WIDTH / 2), y: Math.round(dropAt.y) })
        : freeSpot(id);
      await patchView({ [id]: { ...spot, collapsed: false } });
      setSelectedEntity(id);
      setPanelChoice(true);
    }
  };

  /** The canvas takes a palette entity dropped on it. */
  const onCanvasDragOver = (e: DragEvent) => {
    if (readOnly || dirty || !e.dataTransfer.types.includes(NEW_ENTITY_DRAG_TYPE)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };
  const onCanvasDrop = (e: DragEvent) => {
    if (readOnly || dirty || !e.dataTransfer.types.includes(NEW_ENTITY_DRAG_TYPE)) return;
    e.preventDefault();
    void addEntity(flow.screenToFlowPosition({ x: e.clientX, y: e.clientY }));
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
    if (plan.entityIds[0]) { setSelectedEntity(plan.entityIds[0]); setPanelChoice(true); }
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

  // Entity rail: placed + stub entities from the view slice, plus server search.
  const [q, setQ] = useState("");
  const [debouncedQ] = useDebouncedValue(q, 300);
  const search = useApiQuery<{ kind: string; id: string; name: string }[]>(
    debouncedQ.trim() ? `/data-models/${modelId}/search?q=${encodeURIComponent(debouncedQ.trim())}` : null,
  );
  const railEntities = useMemo(() => {
    const local = (content.data?.entities ?? []).map((e) => ({ id: e.id, name: physical && e.namespace ? `${e.namespace}.${e.name}` : e.name }));
    const needle = q.trim().toLowerCase();
    const filtered = needle ? local.filter((e) => e.name.toLowerCase().includes(needle)) : local;
    const seen = new Set(filtered.map((e) => e.id));
    const remote = (search.data ?? []).filter((r) => r.kind === "entity" && !seen.has(r.id));
    const byName = (a: { name: string }, b: { name: string }) =>
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
    return [...filtered.sort(byName), ...remote.map((r) => ({ id: r.id, name: r.name })).sort(byName)];
  }, [content.data, physical, q, search.data]);

  // With an entity selected, list only the relationships it takes part in.
  const focusEntity = content.data?.entities.find((e) => e.id === selectedEntity) ?? null;
  const relationships = (content.data?.relationships ?? []).filter(
    (r) => !focusEntity || r.parent_entity_id === focusEntity.id || r.child_entity_id === focusEntity.id,
  );
  // Keyboard shortcuts, as in the BPM editor. Latest handlers through a ref so
  // the listener is added once. Typing in a field or a dialog is left alone.
  const shortcuts = useRef({ doUndo, doRedo, fitNow, deleteRel: () => {}, canUndo: false, canRedo: false, canDelete: false });
  shortcuts.current = {
    doUndo,
    doRedo,
    fitNow,
    deleteRel: () => selectedRel && void run([{ op: "relationship.delete", id: selectedRel }]),
    canUndo: !readOnly && !dirty && session.undo.length > 0,
    canRedo: !readOnly && !dirty && session.redo.length > 0,
    canDelete: !readOnly && !dirty && !!selectedRel,
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target instanceof Element ? e.target : null;
      if (el?.closest("input, textarea, select, [contenteditable='true'], [role='dialog'], [role='menu'], [role='listbox']")) return;
      const k = shortcuts.current;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && key === "z" && !e.shiftKey) {
        e.preventDefault();
        if (k.canUndo) k.doUndo();
      } else if (mod && (key === "y" || (key === "z" && e.shiftKey))) {
        e.preventDefault();
        if (k.canRedo) k.doRedo();
      } else if (!mod && (e.key === "Delete" || e.key === "Backspace")) {
        if (k.canDelete) {
          e.preventDefault();
          k.deleteRel();
        }
      } else if (!mod && !e.altKey && key === "f") {
        k.fitNow();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!sessionReady(session)) return <WorkspaceGate session={session} />;
  const detailData = session.detail.data!;
  const contentData = content.data!;
  const currentView = view!;
  const placed = currentView.elements;

  const tools = (
    <>
      <Box sx={{ flex: 1 }} />
      <TextField
        select
        size="small"
        label={t("dataModels.view")}
        value={currentView.id}
        onChange={(e) => { if (canLeaveDraft()) { setDirty(false); setSelectedEntity(null); session.setViewId(e.target.value); } }}
        sx={{ minWidth: 150 }}
      >
        {detailData.views.map((v) => (
          <MenuItem key={v.id} value={v.id}>
            {v.name}
          </MenuItem>
        ))}
      </TextField>
      <Tooltip title={railShown ? label("hideEntityList", "hideTableList") : label("showEntityList", "showTableList")}>
          <IconButton
            ref={railToggleRef}
            size="small"
            aria-label={railShown ? label("hideEntityList", "hideTableList") : label("showEntityList", "showTableList")}
            aria-pressed={railShown}
            aria-controls="dm-entity-rail"
            color={railShown ? "primary" : "default"}
            onClick={toggleRail}
          >
            <MaterialSymbol icon="list" size={20} />
          </IconButton>
        </Tooltip>
      <Tooltip title={panelOpen ? t("dataModels.hidePanel") : t("dataModels.showPanel")}>
        <IconButton
          ref={panelToggleRef}
          size="small"
          aria-label={panelOpen ? t("dataModels.hidePanel") : t("dataModels.showPanel")}
          aria-controls="dm-side-panel"
          aria-pressed={panelOpen}
          color={panelOpen ? "primary" : "default"}
          onClick={togglePanel}
        >
          <MaterialSymbol icon="view_sidebar" size={20} />
        </IconButton>
      </Tooltip>
    </>
  );

  return (
    <WorkspaceFrame session={{ ...session, undo: dirty ? [] : session.undo, redo: dirty ? [] : session.redo, busy: session.busy }} tools={tools} publishingBlocked={dirty}>
      <Stack role="toolbar" aria-label={t("dataModels.erdEditing.createToolbar")} direction="row" alignItems="center" spacing={1} useFlexGap sx={{ px: 2, py: 1, flexWrap: "wrap", borderBottom: 1, borderColor: "divider", bgcolor: "background.paper" }}>
        <Button size="small" variant="outlined" aria-label={label("addEntity", "addTable")} disabled={readOnly || dirty}
          draggable={!readOnly && !dirty} onDragStart={(e) => { if (readOnly || dirty) { e.preventDefault(); return; } e.dataTransfer.setData(NEW_ENTITY_DRAG_TYPE, "new"); e.dataTransfer.effectAllowed = "copy"; }}
          startIcon={<span aria-hidden="true"><MaterialSymbol icon="add_box" size={18} /></span>} onClick={() => void addEntity()}>{label("addEntity", "addTable")}</Button>
        <Button size="small" aria-label={t("dataModels.importFromInventory")} disabled={readOnly || dirty}
          startIcon={<span aria-hidden="true"><MaterialSymbol icon="input" size={18} /></span>} onClick={() => setImporting(true)}>{t("dataModels.importFromInventory")}</Button>
        <Button size="small" aria-label={label("erdEditing.addSelectedRelationship", "addSelectedRelationship")} disabled={readOnly || dirty || !selectedEntity}
          startIcon={<span aria-hidden="true"><MaterialSymbol icon="conversion_path" size={18} /></span>} onClick={() => selectedEntity && setRelDraft({ childEntityId: selectedEntity })}>{t("dataModels.addRelationship")}</Button>
        <Typography role="status" aria-live="polite" variant="caption" color={saveStatus === "error" ? "error" : "text.secondary"} sx={{ marginInlineStart: "auto" }}>
          {t(`dataModels.erdEditing.${saveStatus === "idle" ? (dirty ? "editing" : "saved") : saveStatus === "error" ? "failed" : saveStatus}`)}
        </Typography>
        <Button size="small" aria-haspopup="menu" onClick={(e) => setMoreAnchor(e.currentTarget)} endIcon={<span aria-hidden="true"><MaterialSymbol icon="expand_more" size={18} /></span>}>{t("editor.toolbar.moreActions")}</Button>
        <Menu anchorEl={moreAnchor} open={!!moreAnchor} onClose={() => setMoreAnchor(null)}>
          <MenuItem disabled={readOnly || dirty || Object.keys(placed).length < 2} onClick={() => { setMoreAnchor(null); void autoArrange(); }}>{t("dataModels.autoArrange")}</MenuItem>
          <MenuItem onClick={() => { setMoreAnchor(null); void session.validate(); }}>{t("dataModels.validate")}</MenuItem>
        </Menu>
      </Stack>
      {physical && <Typography variant="caption" sx={{ px: 2, py: 0.5, borderBottom: 1, borderColor: "divider", color: "text.secondary" }}>{t("dataModels.physicalUi.canvasHelp")}</Typography>}
      <Box ref={setBodyEl} data-testid="dm-body" sx={{ display: "flex", flex: 1, minHeight: 0, position: "relative" }}>
        <Box
          id="dm-entity-rail"
          data-testid="dm-entity-rail"
          data-mode={layout.rail.mode}
          onKeyDown={(e) => {
            if (railFloats && e.key === "Escape") {
              setRailOpen(false);
              railToggleRef.current?.focus();
            }
          }}
          sx={{
            width: layout.rail.width,
            flexShrink: 0,
            borderInlineEnd: 1,
            borderColor: "divider",
            display: railShown ? "flex" : "none",
            flexDirection: "column",
            bgcolor: "background.paper",
            ...(railFloats && { position: "absolute", insetInlineStart: 0, top: 0, bottom: 0, zIndex: 8, boxShadow: 8 }),
          }}
        >
          <TextField
            size="small"
            sx={{ m: 1 }}
            label={label("findEntity", "findTable")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <List dense sx={{ overflow: "auto", flex: 1 }} aria-label={label("entities", "tables")}>
            {railEntities.map((e) => (
              <ListItemButton key={e.id} selected={e.id === selectedEntity} onClick={() => selectEntity(e.id, "rail")}>
                <ListItemText primary={e.name} slotProps={{ primary: { dir: "auto", noWrap: true } }} />
                {canEdit && (
                  <Tooltip title={placed[e.id] ? t("dataModels.removeFromView") : t("dataModels.showInView")}>
                    <IconButton
                      size="small"
                      edge="end"
                      disabled={!canLayout}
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
        <Box
          ref={canvasRef}
          data-testid="dm-canvas"
          sx={{
            flex: 1,
            minWidth: 0,
            position: "relative",
            // While a connection is drawn every dot shows, and every other box
            // is outlined as a place it can be dropped.
            "& .dm-connecting .dm-anchor": { opacity: 1 },
            ...(connectingFrom && {
              [`& .dm-connecting .react-flow__node:not([data-id="${connectingFrom}"]) .dm-entity`]: {
                outline: 2,
                outlineStyle: "dashed",
                outlineColor: "primary.main",
                outlineOffset: 3,
              },
            }),
          }}
          dir="ltr"
          onDragOver={onCanvasDragOver}
          onDrop={onCanvasDrop}
        >
          {canEdit && !hintSeen && Object.keys(placed).length >= 2 && contentData.relationships.length === 0 && (
            // Shown once per browser: two boxes and no line yet is when people get stuck.
            <Alert
              dir={i18n.dir()}
              severity="info"
              icon={<MaterialSymbol icon="conversion_path" size={20} />}
              onClose={dismissHint}
              data-testid="dm-connect-hint"
              sx={{ position: "absolute", bottom: 16, left: "50%", transform: "translateX(-50%)", zIndex: 6, boxShadow: 2 }}
            >
              {t("dataModels.connectHintFirst")}
            </Alert>
          )}
          {contentData.entities.length === 0 && (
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
                    <Button disabled={readOnly} startIcon={<MaterialSymbol icon="add" size={18} />} onClick={() => void addEntity()}>
                      {label("addEntity", "addTable")}
                    </Button>
                  </Stack>
                )}
              </Stack>
            </Box>
          )}
          <ErdCanvas
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onNodeDragStop={onNodeDragStop}
            onConnect={onConnect}
            onConnectStart={(_, p) => setConnectingFrom(p.nodeId ?? null)}
            onConnectEnd={() => setConnectingFrom(null)}
            className={connectingFrom ? "dm-connecting" : undefined}
            connectionLineStyle={{ stroke: theme.palette.primary.main, strokeWidth: 2, strokeDasharray: "6 4" }}
            onNodeClick={(_, n) => {
              selectEntity(n.id, "canvas");
              setSelectedRel(null);
            }}
            onEdgeClick={(_, e) => setSelectedRel(e.id)}
            onEdgeDoubleClick={(_, e) => {
              setSelectedRel(e.id);
              if (!readOnly && !dirty) editRelationship(e.id);
            }}
            onPaneClick={() => setSelectedRel(null)}
            // Deleting is a command (the Delete shortcut above); React Flow's own
            // key would only drop the line from the screen.
            deleteKeyCode={null}
            nodesConnectable={canEdit && !dirty}
            connectionMode={ConnectionMode.Loose}
            nodesDraggable={canLayout}
          />
        </Box>
        <Box
          data-testid="dm-side-column"
          data-mode={layout.panel.mode}
          onKeyDown={(e) => {
            if (panelFloats && e.key === "Escape" && !(e.target instanceof Element && e.target.closest("[role='dialog'], [role='menu'], [role='listbox']"))) {
              setPanelChoice(false);
              panelToggleRef.current?.focus();
            }
          }}
          sx={{
            display: panelOpen ? "flex" : "none",
            flexShrink: 0,
            bgcolor: "background.paper",
            ...(panelFloats && { position: "absolute", insetInlineEnd: 0, top: 0, bottom: 0, zIndex: 8, boxShadow: 8 }),
          }}
        >
        <PanelResizer
          width={layout.panel.width}
          max={layout.panel.maxWidth}
          onResize={(width) => { setExpandedEditor(false); setPanelWidth(width); }}
          onCommit={commitPanelWidth}
        />
        <Box sx={{ width: layout.panel.width, display: "flex", flexDirection: "column", minHeight: 0 }}>
          <Stack direction="row" alignItems="center" sx={{ px: 1.5, py: 0.5, borderBottom: 1, borderColor: "divider" }}>
            <Typography variant="subtitle2" sx={{ flex: 1 }}>{t("dataModels.erdEditing.properties")}</Typography>
            <ToolButton label={t(physical ? (expandedEditor ? "dataModels.physicalUi.compact" : "dataModels.physicalUi.expand") : expandedEditor ? "dataModels.erdEditing.compact" : "dataModels.erdEditing.expand")} icon={expandedEditor ? "close_fullscreen" : "open_in_full"} onClick={() => setExpandedEditor(!expandedEditor)} />
            <ToolButton label={t("dataModels.erdEditing.closeProperties")} icon="close" onClick={togglePanel} />
          </Stack>
        <Box
          id="dm-side-panel"
          data-testid="dm-side-panel"
          ref={sidePanelRef}
          tabIndex={-1}
          sx={{ width: layout.panel.width, flex: 1, minHeight: 0, overflow: "auto" }}
        >
          {selectedEntity && contentData.entities.some((e) => e.id === selectedEntity) ? (
            <EntityEditor
              key={selectedEntity}
              onDirtyChange={setDirty}
              content={contentData}
              entityId={selectedEntity}
              readOnly={readOnly}
              onRun={saveEdits}
              onAddRelationship={(childEntityId) => setRelDraft({ childEntityId })}
            />
          ) : (
            <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
              {label("selectEntity", "selectTable")}
            </Typography>
          )}
          <Divider />
          {/* Accessible alternative to the drawn notation: every relationship in words. */}
          <Typography variant="overline" sx={{ px: 1.5 }}>
            {focusEntity ? t(physical ? "dataModels.physicalUi.relationshipsOf" : "dataModels.relationshipsOf", { name: focusEntity.name }) : t("dataModels.relationships")}
          </Typography>
          <List dense aria-label={t("dataModels.relationships")}>
            {relationships.map((r) => (
              <ListItemButton key={r.id} selected={r.id === selectedRel} onClick={() => setSelectedRel(r.id)}>
                <ListItemText
                  primary={r.name}
                  secondary={contentData.descriptions[r.id]}
                  slotProps={{ primary: { dir: "auto" }, secondary: { dir: "auto" } }}
                />
                {canEdit && (
                  <IconButton
                    size="small"
                    disabled={readOnly || dirty}
                    aria-label={t("dataModels.editRelationshipNamed", { name: r.name })}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      setSelectedRel(r.id);
                      editRelationship(r.id);
                    }}
                  >
                    <MaterialSymbol icon="edit" size={16} />
                  </IconButton>
                )}
                {canEdit && (
                  <IconButton
                    size="small"
                    edge="end"
                    disabled={readOnly || dirty}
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
        </Box>
      </Box>

      {relDraft && (
        <RelationshipDialog
          key={`${relDraft.relationshipId ?? ""}:${relDraft.childEntityId}:${relDraft.parentEntityId ?? ""}:${relDraft.childAttributeId ?? ""}`}
          open
          content={contentData}
          draft={relDraft}
          readOnly={readOnly}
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
        content={contentData}
        onClose={() => setImporting(false)}
        onApply={importCards}
      />
    </WorkspaceFrame>
  );
}
