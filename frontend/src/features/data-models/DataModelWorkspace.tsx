/**
 * Data Model Designer — isolated POC workspace.
 *
 * Semantics come from the server's command API; the canvas is a React Flow
 * projection of (semantic content + one view's layout). Layout edits go to the
 * view endpoint and never touch semantics; every semantic edit is a command
 * carrying ``expected_revision`` and an idempotency key, and its server-built
 * inverse feeds undo.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { Link as RouterLink, useParams } from "react-router";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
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
import { useTheme } from "@mui/material/styles";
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
import CanvasPalette, { NEW_ENTITY_DRAG_TYPE } from "./CanvasPalette";
import PanelResizer from "./PanelResizer";
import {
  readConnectHintSeen,
  readPanelOpenChoice,
  readPanelWidth,
  writeConnectHintSeen,
  writePanelOpen,
  writePanelWidth,
} from "./panelPrefs";
import { autoLayout, estimateSize, freeSpot as findFreeSpot, placeBeside, type Rect, type Size } from "./erdLayout";
import RelationshipDialog, { type RelationshipDraft } from "./RelationshipDialog";
import ShareModelDialog from "./ShareModelDialog";
import { ENTITY_WIDTH, project, type EntityNodeData } from "./erdProjection";
import { useElementWidth } from "./useElementWidth";
import { workspaceLayout } from "./workspaceLayout";

const nodeTypes = { dmEntity: EntityNode };
const edgeTypes = { dmRelationship: CrowsFootEdge };
const UNDO_LIMIT = 100;

/**
 * One undo or redo step: the operations and the idempotency key they are sent
 * with. The key stays with the step until the server accepts it, so a retry
 * after a lost response is answered from the server's record, not applied twice.
 */
interface HistoryStep {
  ops: DmOp[];
  key: string;
}
const historyStep = (ops: DmOp[]): HistoryStep => ({ ops, key: crypto.randomUUID() });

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

function ToolbarDivider() {
  return <Divider orientation="vertical" flexItem sx={{ mx: 0.5, my: 0.5 }} />;
}

/** An icon button whose name is its label; the tooltip adds the hint and shortcut. */
function ToolButton({
  label,
  icon,
  onClick,
  disabled = false,
  hint,
  shortcut,
}: {
  label: string;
  icon: string;
  onClick: () => void;
  disabled?: boolean;
  hint?: string;
  shortcut?: string;
}) {
  const tip = [hint ?? label, shortcut ? `(${shortcut})` : ""].filter(Boolean).join(" ");
  return (
    <Tooltip title={tip}>
      <span>
        <IconButton size="small" aria-label={label} disabled={disabled} onClick={onClick}>
          <MaterialSymbol icon={icon} size={20} />
        </IconButton>
      </span>
    </Tooltip>
  );
}

function Workspace({ modelId }: { modelId: string }) {
  const { t, i18n } = useTranslation("diagrams");
  const theme = useTheme();
  const { user } = useAuthContext();
  const perms = user?.permissions ?? {};
  const [detailKey, setDetailKey] = useState(0);
  const detail = useApiQuery<DmModelDetail>(`/data-models/${modelId}`, { refetchKey: detailKey });
  // The role permission is the ceiling; a model shared at View narrows it.
  const sharedToView = detail.data?.my_access === "view";
  const canEdit = !!(perms["*"] || perms["data_models.edit"]) && !sharedToView;
  const canPublish = !!(perms["*"] || perms["data_models.publish"]) && !sharedToView;
  const canManage = detail.data?.my_access === "manage";
  const [shareOpen, setShareOpen] = useState(false);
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

  // One command at a time: the ref answers at once (a double click, a held
  // shortcut), the state drives the UI.
  const pendingRef = useRef(false);
  const [busy, setBusy] = useState(false);
  // Publishing snapshots the model and this view: while it is on its way no
  // edit, undo, redo or layout change may start. Ref for a double click, state
  // for the UI.
  const publishingRef = useRef(false);
  const [publishing, setPublishing] = useState(false);
  // The newest semantic revision this page knows the server holds: from the
  // last command it ran, or the content, whichever is newer. Every command is
  // sent against it, never against content that may not have refreshed yet.
  const revisionRef = useRef<number | null>(null);
  if (content.data && (revisionRef.current === null || content.data.revision > revisionRef.current)) {
    revisionRef.current = content.data.revision;
  }
  // Edits wait until the content shows at least this revision: an editor that
  // builds its next command from content one command behind would undo it.
  const [awaitRevision, setAwaitRevision] = useState(0);
  const syncing = !!content.data && content.data.revision < awaitRevision;
  const [message, setMessage] = useState<{ severity: "error" | "warning" | "success"; text: string } | null>(null);
  const [undo, setUndo] = useState<HistoryStep[]>([]);
  const [redo, setRedo] = useState<HistoryStep[]>([]);
  const [selectedEntity, setSelectedEntity] = useState<string | null>(null);
  const [selectedRel, setSelectedRel] = useState<string | null>(null);
  const [relDraft, setRelDraft] = useState<RelationshipDraft | null>(null);
  const [findings, setFindings] = useState<DmFinding[] | null>(null);
  const [importing, setImporting] = useState(false);
  // The columns beside the canvas take what the measured width allows
  // (workspaceLayout): docked while the canvas keeps its minimum, floating
  // over it past that. The panel follows the person's choice if they made
  // one, else it is open where it docks and closed where it would float.
  const [panelChoice, setPanelChoice] = useState(readPanelOpenChoice);
  const [panelWidth, setPanelWidth] = useState(readPanelWidth);
  const [panelCommitted, setPanelCommitted] = useState(panelWidth);
  const [bodyEl, setBodyEl] = useState<HTMLDivElement | null>(null);
  const layout = workspaceLayout(useElementWidth(bodyEl), panelWidth);
  const panelOpen = panelChoice ?? layout.panel.mode === "docked";
  const panelFloats = layout.panel.mode === "overlay";
  const [railOpen, setRailOpen] = useState(false);
  const railFloats = layout.rail.mode === "overlay";
  const railShown = !railFloats || railOpen;
  const panelToggleRef = useRef<HTMLButtonElement>(null);
  const railToggleRef = useRef<HTMLButtonElement>(null);
  const togglePanel = () => {
    writePanelOpen(!panelOpen);
    setPanelChoice(!panelOpen);
    // Two floating columns would cover each other: opening one closes the other.
    if (!panelOpen && panelFloats && railFloats) setRailOpen(false);
  };
  const toggleRail = () => {
    if (!railOpen && railFloats && panelFloats && panelOpen) setPanelChoice(false);
    setRailOpen(!railOpen);
  };
  // Where the panel floats, picking an entity brings its properties forward:
  // the floating list closes and the panel opens (not remembered as a choice).
  // Where it docks, nothing else moves.
  const focusPanelSoon = useRef(false);
  const selectEntity = (id: string, from: "rail" | "canvas") => {
    setSelectedEntity(id);
    if (!panelFloats) return;
    if (railFloats) setRailOpen(false);
    setPanelChoice(true);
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

  // The content could not be read: what is shown may be behind the server,
  // so nothing is edited from it until a reload succeeds.
  const contentStale = !!content.error;
  // The canvas changed width (a column opened, closed, docked, floated or was
  // resized): show the whole diagram again once the change has settled.
  const canvasInsets = `${railFloats ? 0 : layout.rail.width}|${
    panelOpen && !panelFloats ? Math.min(panelCommitted, layout.panel.maxWidth) : 0
  }`;
  const lastInsets = useRef(canvasInsets);
  useEffect(() => {
    if (lastInsets.current === canvasInsets) return;
    lastInsets.current = canvasInsets;
    const timer = window.setTimeout(() => void flow.fitView({ padding: 0.15, duration: 300 }), 150);
    return () => window.clearTimeout(timer);
  }, [canvasInsets, flow]);

  const readOnly = !canEdit || detail.data?.status === "archived" || busy || syncing || contentStale || publishing;
  /** Layout may change: allowed to edit, and no publication snapshot in flight. */
  const canLayout = canEdit && !publishing;

  /**
   * Send one command. ``kind`` says what it is: a new edit (its inverse goes on
   * the undo stack and clears redo), or the top undo / redo step, which moves
   * to the other stack only once the server has accepted it. A failure leaves
   * both stacks as they were, except a revision conflict: then someone else
   * changed the model and no stored inverse applies any more.
   */
  const run = useCallback(
    async (ops: DmOp[], kind: "fresh" | "undo" | "redo" = "fresh", key?: string): Promise<DmCommandResult | null> => {
      const expected = revisionRef.current;
      if (expected === null || ops.length === 0 || pendingRef.current || publishingRef.current) return null;
      pendingRef.current = true;
      setBusy(true);
      try {
        const res = await api.post<DmCommandResult>(`/data-models/${modelId}/commands`, {
          expected_revision: expected,
          idempotency_key: key ?? crypto.randomUUID(),
          ops,
        });
        revisionRef.current = Math.max(revisionRef.current ?? 0, res.revision);
        setAwaitRevision((r) => Math.max(r, res.revision));
        const inverse = historyStep(res.inverse_ops);
        if (kind === "undo") {
          setUndo((u) => u.slice(0, -1));
          setRedo((r) => [...r, inverse].slice(-UNDO_LIMIT));
        } else if (kind === "redo") {
          setRedo((r) => r.slice(0, -1));
          setUndo((u) => [...u, inverse].slice(-UNDO_LIMIT));
        } else {
          setUndo((u) => [...u, inverse].slice(-UNDO_LIMIT));
          setRedo([]);
        }
        setMessage(null);
        reload();
        return res;
      } catch (err) {
        if (errorCode(err) === "DM_REVISION_CONFLICT") {
          // Someone else changed the model: our inverses no longer apply.
          setUndo([]);
          setRedo([]);
          const current = (err as ApiError).detail as { current_revision?: number } | undefined;
          if (typeof current?.current_revision === "number") {
            const latest = current.current_revision;
            setAwaitRevision((r) => Math.max(r, latest));
          }
          setMessage({ severity: "warning", text: t("dataModels.conflict") });
          reload();
        } else setMessage({ severity: "error", text: errorText(err) });
        return null;
      } finally {
        pendingRef.current = false;
        setBusy(false);
      }
    },
    [modelId, reload, t],
  );

  const doUndo = () => {
    const step = undo[undo.length - 1];
    if (step) void run(step.ops, "undo", step.key);
  };
  const doRedo = () => {
    const step = redo[redo.length - 1];
    if (step) void run(step.ops, "redo", step.key);
  };

  const contentRef = useRef(content.data);
  contentRef.current = content.data;

  // Layout saves go one after another, each against the view the last one
  // returned: two quick drags used to send the same revision and conflict.
  const viewRef = useRef(view);
  viewRef.current = view;
  const viewSaves = useRef<Promise<void>>(Promise.resolve());

  /** Layout-only change: never a semantic command, never in the undo stack. */
  const savePatch = useCallback(
    async (elements: Record<string, { x: number; y: number; collapsed: boolean } | null>) => {
      const current = viewRef.current;
      if (!current) return;
      try {
        const next = await api.patch<DmView>(`/data-models/${modelId}/views/${current.id}`, {
          expected_view_revision: current.view_revision,
          elements,
        });
        viewRef.current = next;
        setView((cur) => (cur && cur.id === next.id && cur.view_revision > next.view_revision ? cur : next));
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
    [modelId, t],
  );
  const patchView = useCallback(
    (elements: Record<string, { x: number; y: number; collapsed: boolean } | null>) => {
      // A layout change after the snapshot started would not be in it.
      if (publishingRef.current) return viewSaves.current;
      const next = viewSaves.current.then(() => savePatch(elements));
      viewSaves.current = next;
      return next;
    },
    [savePatch],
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
    if (!canEdit || !c.source || c.source === c.target) return;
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
    const res = await run([{ op: "entity.create", id, name: t("dataModels.newEntityName", { n }) }]);
    if (res) {
      const spot = dropAt
        ? findFreeSpot(placedRects(), sizeOf(id), { x: Math.round(dropAt.x - ENTITY_WIDTH / 2), y: Math.round(dropAt.y) })
        : freeSpot(id);
      await patchView({ [id]: { ...spot, collapsed: false } });
      setSelectedEntity(id);
    }
  };

  /** The canvas takes a palette entity dropped on it. */
  const onCanvasDragOver = (e: DragEvent) => {
    if (readOnly || !e.dataTransfer.types.includes(NEW_ENTITY_DRAG_TYPE)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };
  const onCanvasDrop = (e: DragEvent) => {
    if (readOnly || !e.dataTransfer.types.includes(NEW_ENTITY_DRAG_TYPE)) return;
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
    // Publishing while an edit is on its way would snapshot the revision before
    // it; a second click while one is on its way would publish twice.
    if (publishingRef.current || pendingRef.current || syncing) return;
    publishingRef.current = true;
    setPublishing(true);
    try {
      // Layout saves already queued go first, so the snapshot holds the boxes
      // where they were last put. New ones are refused until this is done.
      let queued: Promise<void>;
      do {
        queued = viewSaves.current;
        await queued;
      } while (queued !== viewSaves.current);
      const res = await api.post<{ number: number }>(`/data-models/${modelId}/publish`, {});
      setMessage({ severity: "success", text: t("dataModels.published", { number: res.number }) });
      setDetailKey((k) => k + 1);
    } catch (err) {
      const d = err instanceof ApiError ? (err.detail as { findings?: DmFinding[] }) : undefined;
      if (d?.findings) setFindings(d.findings);
      setMessage({ severity: "error", text: errorText(err) });
    } finally {
      publishingRef.current = false;
      setPublishing(false);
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
  // Keyboard shortcuts, as in the BPM editor. Latest handlers through a ref so
  // the listener is added once. Typing in a field or a dialog is left alone.
  const shortcuts = useRef({ doUndo, doRedo, fitNow, deleteRel: () => {}, canUndo: false, canRedo: false, canDelete: false });
  shortcuts.current = {
    doUndo,
    doRedo,
    fitNow,
    deleteRel: () => selectedRel && void run([{ op: "relationship.delete", id: selectedRel }]),
    canUndo: !readOnly && undo.length > 0,
    canRedo: !readOnly && redo.length > 0,
    canDelete: !readOnly && !!selectedRel,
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
  if (content.error && !content.data) {
    return (
      <Alert
        severity="error"
        data-testid="dm-content-error"
        action={
          <Button color="inherit" size="small" onClick={() => setContentKey((k) => k + 1)} disabled={content.loading}>
            {t("dataModels.retry")}
          </Button>
        }
      >
        {t("dataModels.contentLoadFailed")} {errorText(content.error)}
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
      {/* Toolbar, laid out like the BPM process editor's: icon groups split by dividers. */}
      <Stack
        direction="row"
        spacing={0.5}
        alignItems="center"
        sx={{ px: 1.5, py: 0.75, borderBottom: 1, borderColor: "divider", bgcolor: "background.paper", flexWrap: "wrap" }}
      >
        <Tooltip title={t("dataModels.backToList")}>
          <IconButton component={RouterLink} to="/data-models" size="small" aria-label={t("dataModels.backToList")}>
            <MaterialSymbol icon="arrow_back" size={20} />
          </IconButton>
        </Tooltip>
        <MaterialSymbol icon="schema" size={20} />
        <Typography variant="subtitle1" component="h1" dir="auto" noWrap sx={{ maxWidth: 320, fontWeight: 600 }}>
          {detail.data.name}
        </Typography>
        <Chip size="small" label={t(`dataModels.kind.${detail.data.kind}`)} />
        <Chip size="small" variant="outlined" label={t("dataModels.revision", { n: content.data.revision })} />
        <ToolbarDivider />
        <ToolButton label={t("dataModels.undo")} shortcut="Ctrl+Z" icon="undo" disabled={readOnly || undo.length === 0} onClick={doUndo} />
        <ToolButton label={t("dataModels.redo")} shortcut="Ctrl+Y" icon="redo" disabled={readOnly || redo.length === 0} onClick={doRedo} />
        <ToolbarDivider />
        <ToolButton label={t("dataModels.zoomIn")} icon="zoom_in" onClick={() => void flow.zoomIn({ duration: 200 })} />
        <ToolButton label={t("dataModels.zoomOut")} icon="zoom_out" onClick={() => void flow.zoomOut({ duration: 200 })} />
        <ToolButton label={t("dataModels.fitView")} shortcut="F" icon="fit_screen" onClick={fitNow} />
        <ToolButton
          label={t("dataModels.autoArrange")}
          hint={t("dataModels.autoArrangeHint")}
          icon="auto_awesome_mosaic"
          disabled={readOnly || Object.keys(placed).length < 2}
          onClick={autoArrange}
        />
        <ToolbarDivider />
        <ToolButton label={t("dataModels.validate")} icon="rule" onClick={validate} />
        <Box sx={{ flex: 1 }} />
        <TextField
          select
          size="small"
          label={t("dataModels.view")}
          value={view.id}
          onChange={(e) => setViewId(e.target.value)}
          sx={{ minWidth: 150 }}
        >
          {detail.data.views.map((v) => (
            <MenuItem key={v.id} value={v.id}>
              {v.name}
            </MenuItem>
          ))}
        </TextField>
        {railFloats && (
          <Tooltip title={railOpen ? t("dataModels.hideEntityList") : t("dataModels.showEntityList")}>
            <IconButton
              ref={railToggleRef}
              size="small"
              aria-label={railOpen ? t("dataModels.hideEntityList") : t("dataModels.showEntityList")}
              aria-pressed={railOpen}
              aria-controls="dm-entity-rail"
              color={railOpen ? "primary" : "default"}
              onClick={toggleRail}
            >
              <MaterialSymbol icon="list" size={20} />
            </IconButton>
          </Tooltip>
        )}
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
        {canManage && (
          <Tooltip title={t("dataModels.share.menu")}>
            <IconButton
              size="small"
              aria-label={t("dataModels.share.menu")}
              color={detail.data?.access === "restricted" ? "primary" : "default"}
              onClick={() => setShareOpen(true)}
            >
              <MaterialSymbol icon={detail.data?.access === "restricted" ? "lock" : "share"} size={20} />
            </IconButton>
          </Tooltip>
        )}
        {canPublish && (
          <Button
            variant="contained"
            size="small"
            onClick={publish}
            disabled={busy || syncing || contentStale || publishing}
            aria-busy={publishing}
            startIcon={publishing ? <CircularProgress size={16} color="inherit" /> : <MaterialSymbol icon="publish" size={18} />}
            sx={{ ml: 1 }}
          >
            {publishing ? t("dataModels.publishing") : t("dataModels.publish")}
          </Button>
        )}
      </Stack>
      {(busy || syncing || publishing) && <LinearProgress />}
      {canManage && (
        <ShareModelDialog
          open={shareOpen}
          modelId={modelId}
          modelName={detail.data?.name ?? ""}
          onClose={() => setShareOpen(false)}
          onSaved={() => setDetailKey((k) => k + 1)}
        />
      )}
      {sharedToView && (
        <Alert severity="info" sx={{ borderRadius: 0 }}>
          {t("dataModels.share.viewOnlyBanner")}
        </Alert>
      )}
      {contentStale && (
        <Alert
          severity="warning"
          data-testid="dm-content-stale"
          sx={{ borderRadius: 0 }}
          action={
            <Button color="inherit" size="small" onClick={() => setContentKey((k) => k + 1)} disabled={content.loading}>
              {t("dataModels.retry")}
            </Button>
          }
        >
          {t("dataModels.contentStale")}
        </Alert>
      )}
      {message && (
        <Alert severity={message.severity} onClose={() => setMessage(null)} sx={{ borderRadius: 0 }}>
          {message.text}
        </Alert>
      )}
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
            label={t("dataModels.findEntity")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <List dense sx={{ overflow: "auto", flex: 1 }} aria-label={t("dataModels.entities")}>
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
          <CanvasPalette disabled={readOnly} onAddEntity={() => void addEntity()} onImport={() => setImporting(true)} />
          {canEdit && !hintSeen && Object.keys(placed).length >= 2 && content.data.relationships.length === 0 && (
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
                    <Button disabled={readOnly} startIcon={<MaterialSymbol icon="add" size={18} />} onClick={() => void addEntity()}>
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
              if (!readOnly) editRelationship(e.id);
            }}
            onPaneClick={() => setSelectedRel(null)}
            // Deleting is a command (the Delete shortcut above); React Flow's own
            // key would only drop the line from the screen.
            deleteKeyCode={null}
            nodesConnectable={canEdit}
            connectionMode={ConnectionMode.Loose}
            nodesDraggable={canLayout}
            onlyRenderVisibleElements
            minZoom={0.1}
            fitView
          >
            <Background />
            <Controls />
            <MiniMap pannable zoomable />
          </ReactFlow>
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
          onResize={setPanelWidth}
          onCommit={commitPanelWidth}
        />
        <Box
          id="dm-side-panel"
          data-testid="dm-side-panel"
          ref={sidePanelRef}
          tabIndex={-1}
          sx={{ width: layout.panel.width, flexShrink: 0, overflow: "auto" }}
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
                    disabled={readOnly}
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
      </Box>

      {relDraft && (
        <RelationshipDialog
          key={`${relDraft.relationshipId ?? ""}:${relDraft.childEntityId}:${relDraft.parentEntityId ?? ""}:${relDraft.childAttributeId ?? ""}`}
          open
          content={content.data}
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
