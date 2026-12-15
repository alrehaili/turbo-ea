/**
 * The explorer's diagram workspace: the read-only ERD of the opened graph and
 * its toolbar — open / update, auto layout, zoom, fit, full screen, minimap,
 * display mode, relationship labels, legend and a PNG export.
 *
 * Positions are local to this visit and never saved: a dragged table stays
 * where it was put while tables are selected, folded or shown another way;
 * "Auto layout" lays everything out again. The display mode changes what is
 * drawn, never the graph.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Divider from "@mui/material/Divider";
import IconButton from "@mui/material/IconButton";
import Popover from "@mui/material/Popover";
import Stack from "@mui/material/Stack";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { useTheme } from "@mui/material/styles";
import {
  Position,
  getNodesBounds,
  getViewportForBounds,
  useReactFlow,
  type EdgeTypes,
  type NodeTypes,
} from "@xyflow/react";
import { toPng } from "html-to-image";
import MaterialSymbol from "@/components/MaterialSymbol";
import type { CatalogGraph } from "@/types";
import ErdCanvas from "../ErdCanvas";
import { markerPath } from "../CrowsFootEdge";
import { DISPLAY_MODES, layoutTables, physicalSize, toFlow, type DisplayMode } from "./catalogGraphAdapter";
import { minimapShown } from "./catalogLayout";
import { readChoice, readDisplayMode, readFlag, writeDisplayMode, writeFlag } from "./catalogPrefs";
import { useElementWidth } from "../useElementWidth";
import PhysicalFkEdge from "./PhysicalFkEdge";
import PhysicalTableNode, { KeyBadge, physicalNodeCallbacks } from "./PhysicalTableNode";
import type { Point } from "../erdLayout";

const NODE_TYPES: NodeTypes = { catalogTable: PhysicalTableNode };
const EDGE_TYPES: EdgeTypes = { catalogFk: PhysicalFkEdge };
const MODE_ICON: Record<DisplayMode, string> = { tables: "table_rows", keys: "key", all: "view_list" };
/** Narrower than this, the display modes show as icons only (their names stay in tooltips). */
const COMPACT_TOOLBAR_BELOW = 760;
/** How long the canvas must hold a size before the diagram is fitted to it again. */
const REFIT_DELAY = 180;

function ToolGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Stack direction="row" alignItems="center" spacing={0.25} role="group" aria-label={label}>
      {children}
    </Stack>
  );
}

export function ToolButton({
  label,
  icon,
  onClick,
  active,
  disabled,
  testId,
}: {
  label: string;
  icon: string;
  onClick: (e: React.MouseEvent<HTMLElement>) => void;
  active?: boolean;
  disabled?: boolean;
  testId?: string;
}) {
  return (
    <Tooltip title={label}>
      <span>
        <IconButton
          size="small"
          aria-label={label}
          aria-pressed={active === undefined ? undefined : active}
          disabled={disabled}
          onClick={onClick}
          color={active ? "primary" : "default"}
          data-testid={testId}
        >
          <MaterialSymbol icon={icon} size={20} />
        </IconButton>
      </span>
    </Tooltip>
  );
}

/** A Crow's Foot end, drawn as on the canvas, against a stub of the entity it meets. */
function EndSample({ kind, unknown }: { kind: "zero-many" | "zero-one" | "one-one"; unknown?: boolean }) {
  const theme = useTheme();
  const m = markerPath(64, 10, Position.Left, kind);
  const stroke = theme.palette.text.secondary;
  return (
    <svg width={84} height={20} aria-hidden>
      <path d="M2,10 L64,10" stroke={stroke} strokeWidth={1.5} />
      <rect x={64} y={2} width={18} height={16} rx={2} fill="none" stroke={stroke} />
      <path d={m.d} stroke={stroke} strokeWidth={1.5} fill="none" />
      {m.circle && !unknown && <circle cx={m.circle[0]} cy={m.circle[1]} r={4} fill={theme.palette.background.paper} stroke={stroke} strokeWidth={1.5} />}
      {unknown && (
        <text x={42} y={14} fontSize={12} fontWeight={700} fill={theme.palette.warning.main} textAnchor="middle">
          ?
        </text>
      )}
    </svg>
  );
}

function LegendRow({ sample, children }: { sample: ReactNode; children: ReactNode }) {
  return (
    <Box sx={{ display: "grid", gridTemplateColumns: "88px 1fr", alignItems: "center", gap: 1, py: 0.25 }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>{sample}</Box>
      <Typography variant="body2">{children}</Typography>
    </Box>
  );
}

export function DiagramLegend() {
  const { t } = useTranslation("diagrams");
  const mark = (s: string, color?: string) => (
    <Box component="span" sx={{ fontWeight: 700, width: 16, textAlign: "center", color }}>
      {s}
    </Box>
  );
  return (
    <Box sx={{ p: 2, width: 340 }} data-testid="catalog-legend">
      <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
        {t("dataModels.catalog.legend.columns")}
      </Typography>
      <LegendRow sample={<KeyBadge kind="PK" />}>{t("dataModels.badge.PK")}</LegendRow>
      <LegendRow sample={<KeyBadge kind="FK" />}>{t("dataModels.badge.FK")}</LegendRow>
      <LegendRow sample={<KeyBadge kind="UQ" />}>{t("dataModels.catalog.unique")}</LegendRow>
      <LegendRow sample={<KeyBadge kind="UQ+" />}>{t("dataModels.catalog.compositeUnique")}</LegendRow>
      <LegendRow sample={mark("●")}>{t("dataModels.catalog.notNull")}</LegendRow>
      <LegendRow sample={mark("○")}>{t("dataModels.catalog.nullable")}</LegendRow>
      <LegendRow sample={mark("?", "warning.main")}>{t("dataModels.catalog.nullUnknown")}</LegendRow>
      <LegendRow sample={<Typography sx={{ fontFamily: "monospace", fontSize: 12 }}>TYPE*</Typography>}>
        {t("dataModels.catalog.typeUnmapped")}
      </LegendRow>
      <LegendRow sample={<Box sx={{ display: "flex", color: "warning.main" }}><MaterialSymbol icon="swap_vert" size={16} /></Box>}>
        {t("dataModels.catalog.orderUnverified")}
      </LegendRow>
      <Divider sx={{ my: 1 }} />
      <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
        {t("dataModels.catalog.legend.relationships")}
      </Typography>
      <LegendRow sample={<EndSample kind="zero-many" />}>{t("dataModels.catalog.legend.zeroMany")}</LegendRow>
      <LegendRow sample={<EndSample kind="zero-one" />}>{t("dataModels.catalog.legend.zeroOne")}</LegendRow>
      <LegendRow sample={<EndSample kind="one-one" />}>{t("dataModels.catalog.legend.oneOne")}</LegendRow>
      <LegendRow sample={<EndSample kind="zero-one" unknown />}>{t("dataModels.catalog.legend.parentUnknown")}</LegendRow>
      <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.5 }}>
        {t("dataModels.catalog.legend.direction")}
      </Typography>
      <Divider sx={{ my: 1 }} />
      <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
        {t("dataModels.catalog.legend.tables")}
      </Typography>
      <LegendRow sample={<Box sx={{ width: 40, height: 16, border: 1, borderStyle: "dashed", borderColor: "text.secondary", borderRadius: 0.5 }} />}>
        {t("dataModels.catalog.role.boundary")}
      </LegendRow>
      <LegendRow sample={<MaterialSymbol icon="lock" size={16} />}>{t("dataModels.catalog.legend.outOfScope")}</LegendRow>
      <LegendRow sample={<Box sx={{ display: "flex", color: "info.main" }}><MaterialSymbol icon="info" size={16} /></Box>}>
        {t("dataModels.catalog.legend.noConstraints")}
      </LegendRow>
    </Box>
  );
}

interface Props {
  graph: CatalogGraph;
  selTable: string | null;
  selRel: string | null;
  onSelectTable: (id: string | null) => void;
  onSelectRelationship: (id: string | null) => void;
  /** A click on the empty canvas (after it cleared the selection). */
  onPaneClick?: () => void;
  onOpen: () => void;
  openLabel: string;
  canOpen: boolean;
  stale: boolean;
  /**
   * Whether the toolbar carries the Update button. The catalog's footer is
   * its home; the page asks for this copy only while that footer is out of
   * sight, so the action and the diagram's status show in one place.
   */
  showUpdate?: boolean;
  /** Told the toolbar's height whenever it changes (it wraps on a narrow canvas). */
  onToolbarHeight?: (height: number) => void;
  /** Called with the drawn positions, for a physical draft's layout. */
  positionsRef: React.MutableRefObject<() => Record<string, Point>>;
}

export default function CatalogDiagram({
  graph,
  selTable,
  selRel,
  onSelectTable,
  onSelectRelationship,
  onPaneClick,
  onOpen,
  openLabel,
  canOpen,
  stale,
  showUpdate = false,
  onToolbarHeight,
  positionsRef,
}: Props) {
  const { t } = useTranslation("diagrams");
  const theme = useTheme();
  const flow = useReactFlow();
  const hostRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<DisplayMode>(readDisplayMode);
  const [miniMapChoice, setMiniMapChoice] = useState(() => readChoice("minimap"));
  const [canvasEl, setCanvasEl] = useState<HTMLDivElement | null>(null);
  const canvasWidth = useElementWidth(canvasEl);
  const miniMap = minimapShown(miniMapChoice, graph.tables.length, canvasWidth);
  const compact = canvasWidth > 0 && canvasWidth < COMPACT_TOOLBAR_BELOW;
  const [labels, setLabels] = useState(() => readFlag("labels", false));
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [positions, setPositions] = useState<Record<string, Point>>(() => layoutTables(graph, new Set(), readDisplayMode()));
  const moved = useRef(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [legendAnchor, setLegendAnchor] = useState<HTMLElement | null>(null);
  const [exporting, setExporting] = useState(false);

  // Fit to the boxes as laid out, not to what React Flow has measured: the
  // canvas renders only visible tables, so an off-screen one has no size yet.
  const boundsRef = useRef<{ x: number; y: number; width: number; height: number } | null>(null);
  // Set once the person pans or zooms; a fit clears it. While it is set a
  // resized canvas keeps their view instead of fitting the diagram again.
  const ownView = useRef(false);
  const fit = useCallback(() => {
    ownView.current = false;
    window.setTimeout(() => {
      const b = boundsRef.current;
      if (b && b.width > 0) void flow.fitBounds(b, { padding: 0.08, duration: 250 });
      else void flow.fitView({ padding: 0.12, duration: 250 });
    }, 30);
  }, [flow]);

  // A fit asked for with new positions waits until React Flow has drawn them.
  const fitPending = useRef(true); // also fit once the first layout is drawn
  const relayout = useCallback(
    (nextCollapsed: ReadonlySet<string>, nextMode: DisplayMode) => {
      moved.current = false;
      fitPending.current = true;
      setPositions(layoutTables(graph, nextCollapsed, nextMode));
    },
    [graph],
  );
  useEffect(() => {
    if (!fitPending.current) return;
    fitPending.current = false;
    const id = window.requestAnimationFrame(() => window.requestAnimationFrame(fit));
    return () => window.cancelAnimationFrame(id);
  }, [positions, fit]);

  // A changed display mode re-lays out only while nothing was moved by hand.
  const changeMode = (next: DisplayMode) => {
    setMode(next);
    writeDisplayMode(next);
    if (!moved.current) relayout(collapsed, next);
  };

  useEffect(() => {
    physicalNodeCallbacks.onToggleCollapse = (id) =>
      setCollapsed((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    return () => {
      physicalNodeCallbacks.onToggleCollapse = undefined;
    };
  }, []);

  // React Flow measures each table; handing the sizes back lets the minimap draw them.
  const [measured, setMeasured] = useState<Record<string, { width: number; height: number }>>({});
  const flowData = useMemo(() => {
    const f = toFlow(graph, positions, collapsed, { tableId: selTable, relationshipId: selRel }, { mode, showLabels: labels });
    return { ...f, nodes: f.nodes.map((n) => (measured[n.id] ? { ...n, measured: measured[n.id] } : n)) };
  }, [graph, positions, collapsed, selTable, selRel, mode, labels, measured]);

  useEffect(() => {
    const ids = graph.tables.map((x) => x.id).filter((id) => positions[id]);
    if (!ids.length) {
      boundsRef.current = null;
      return;
    }
    const rects = graph.tables
      .filter((x) => positions[x.id])
      .map((x) => ({ ...positions[x.id], ...physicalSize(x, collapsed.has(x.id), mode) }));
    const minX = Math.min(...rects.map((r) => r.x));
    const minY = Math.min(...rects.map((r) => r.y));
    boundsRef.current = {
      x: minX,
      y: minY,
      width: Math.max(...rects.map((r) => r.x + r.width)) - minX,
      height: Math.max(...rects.map((r) => r.y + r.height)) - minY,
    };
  }, [graph, positions, collapsed, mode]);

  useEffect(() => {
    positionsRef.current = () => Object.fromEntries(Object.entries(positions).map(([id, p]) => [id, { x: p.x, y: p.y }]));
  }, [positions, positionsRef]);

  // A panel opened, closed, resized or floated, a window resized, full screen
  // entered: the canvas changed size, so the diagram is fitted to it again
  // once the size settles — unless the person has set their own view.
  useEffect(() => {
    if (!canvasEl || typeof ResizeObserver === "undefined") return;
    let first = true;
    let timer: number | undefined;
    const observer = new ResizeObserver(() => {
      if (first) {
        first = false; // the observer reports the size it starts with
        return;
      }
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (!ownView.current) fit();
      }, REFIT_DELAY);
    });
    observer.observe(canvasEl);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, [canvasEl, fit]);

  const [toolbarEl, setToolbarEl] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!toolbarEl || !onToolbarHeight) return;
    onToolbarHeight(toolbarEl.getBoundingClientRect().height);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => onToolbarHeight(toolbarEl.getBoundingClientRect().height));
    observer.observe(toolbarEl);
    return () => observer.disconnect();
  }, [toolbarEl, onToolbarHeight]);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === hostRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen?.();
    else void hostRef.current?.requestFullscreen?.();
    fit();
  };

  const exportPng = async () => {
    const viewport = hostRef.current?.querySelector<HTMLElement>(".react-flow__viewport");
    if (!viewport) return;
    setExporting(true);
    try {
      const nodes = flow.getNodes();
      const bounds = getNodesBounds(nodes);
      const pad = 40;
      const width = Math.min(8000, Math.ceil(bounds.width + pad * 2));
      const height = Math.min(8000, Math.ceil(bounds.height + pad * 2));
      const vp = getViewportForBounds(bounds, width, height, 0.1, 2, 0.05);
      const url = await toPng(viewport, {
        backgroundColor: theme.palette.background.paper,
        width,
        height,
        // Material Symbols are a font ligature html-to-image cannot draw.
        filter: (n) => !(n instanceof HTMLElement && n.classList.contains("material-symbols-outlined")),
        style: { width: `${width}px`, height: `${height}px`, transform: `translate(${vp.x}px, ${vp.y}px) scale(${vp.zoom})` },
      });
      const a = document.createElement("a");
      a.href = url;
      a.download = `${graph.schema.fqn.replace(/[^\w.-]+/g, "_")}-erd.png`;
      a.click();
    } finally {
      setExporting(false);
    }
  };

  return (
    <Box ref={hostRef} sx={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0, bgcolor: "background.default" }}>
      <Stack
        ref={setToolbarEl}
        direction="row"
        alignItems="center"
        spacing={0.5}
        sx={{ px: 1, py: 0.5, borderBottom: 1, borderColor: "divider", bgcolor: "background.paper", flexWrap: "wrap", rowGap: 0.5 }}
        data-testid="catalog-diagram-toolbar"
        role="toolbar"
        aria-label={t("dataModels.catalog.diagramToolbar")}
      >
        {showUpdate && stale && canOpen && (
          <>
            <Button
              size="small"
              variant="contained"
              onClick={onOpen}
              startIcon={<MaterialSymbol icon="refresh" size={18} />}
              sx={{ whiteSpace: "nowrap" }}
              data-testid="catalog-update"
            >
              {openLabel}
            </Button>
            <Divider orientation="vertical" flexItem sx={{ mx: 0.5 }} />
          </>
        )}
        <ToolGroup label={t("dataModels.catalog.toolbarView")}>
          <ToolButton label={t("dataModels.catalog.autoLayout")} icon="auto_awesome_mosaic" onClick={() => relayout(collapsed, mode)} testId="catalog-auto-layout" />
          <ToolButton
            label={t("dataModels.zoomIn")}
            icon="zoom_in"
            onClick={() => {
              ownView.current = true;
              void flow.zoomIn({ duration: 200 });
            }}
          />
          <ToolButton
            label={t("dataModels.zoomOut")}
            icon="zoom_out"
            onClick={() => {
              ownView.current = true;
              void flow.zoomOut({ duration: 200 });
            }}
          />
          <ToolButton label={t("dataModels.fitView")} icon="fit_screen" onClick={fit} testId="catalog-fit" />
          <ToolButton
            label={fullscreen ? t("dataModels.catalog.exitFullscreen") : t("dataModels.catalog.fullscreen")}
            icon={fullscreen ? "fullscreen_exit" : "fullscreen"}
            onClick={toggleFullscreen}
            active={fullscreen}
            testId="catalog-fullscreen"
          />
        </ToolGroup>
        <Divider orientation="vertical" flexItem sx={{ mx: 0.5 }} />
        <ToolGroup label={t("dataModels.catalog.toolbarDisplay")}>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={mode}
            onChange={(_e, v: DisplayMode | null) => v && changeMode(v)}
            aria-label={t("dataModels.catalog.displayMode")}
            data-testid="catalog-display-mode"
          >
            {DISPLAY_MODES.map((m) => (
              <Tooltip key={m} title={compact ? t(`dataModels.catalog.mode.${m}`) : ""}>
                <ToggleButton
                  value={m}
                  aria-label={t(`dataModels.catalog.mode.${m}`)}
                  sx={{ px: 1, py: 0.25, textTransform: "none", gap: 0.5 }}
                  data-mode={m}
                >
                  <MaterialSymbol icon={MODE_ICON[m]} size={16} />
                  {!compact && (
                    <Typography variant="caption" sx={{ whiteSpace: "nowrap" }}>
                      {t(`dataModels.catalog.mode.${m}`)}
                    </Typography>
                  )}
                </ToggleButton>
              </Tooltip>
            ))}
          </ToggleButtonGroup>
          <ToolButton
            label={t("dataModels.catalog.relationshipLabels")}
            icon="label"
            active={labels}
            onClick={() => {
              setLabels(!labels);
              writeFlag("labels", !labels);
            }}
            testId="catalog-labels"
          />
          <ToolButton
            label={miniMapChoice === null ? t("dataModels.catalog.minimapAuto") : t("dataModels.catalog.minimap")}
            icon="map"
            active={miniMap}
            onClick={() => {
              setMiniMapChoice(!miniMap);
              writeFlag("minimap", !miniMap);
            }}
            testId="catalog-minimap"
          />
        </ToolGroup>
        <Box sx={{ flex: 1 }} />
        <ToolButton label={t("dataModels.catalog.legend.title")} icon="legend_toggle" onClick={(e) => setLegendAnchor(e.currentTarget)} testId="catalog-legend-button" />
        <ToolButton label={t("dataModels.catalog.exportPng")} icon="download" onClick={() => void exportPng()} disabled={exporting} testId="catalog-export" />
      </Stack>
      <Box ref={setCanvasEl} sx={{ flex: 1, position: "relative", minHeight: 0 }} data-testid="catalog-canvas" dir="ltr">
        <ErdCanvas
          nodes={flowData.nodes}
          edges={flowData.edges}
          nodeTypes={NODE_TYPES}
          edgeTypes={EDGE_TYPES}
          showControls={false}
          colorMode={theme.palette.mode}
          // Fifty tables in full can be taller than any zoom of 0.1 shows; Fit must still show them all.
          minZoom={0.02}
          showMiniMap={miniMap}
          // Small and in the corner, so it does not hide the tables it maps.
          miniMapProps={{
            style: { width: 168, height: 112 },
            ariaLabel: t("dataModels.catalog.minimap"),
            nodeBorderRadius: 2,
          }}
          onMoveStart={(event) => {
            // A programmatic move (fit, zoom buttons) has no event; a drag or a wheel does.
            if (event) ownView.current = true;
          }}
          onNodesChange={(changes) => {
            const sizes = changes.filter((c) => c.type === "dimensions" && c.dimensions);
            if (sizes.length)
              setMeasured((prev) => {
                const next = { ...prev };
                for (const c of sizes) if (c.type === "dimensions" && c.dimensions) next[c.id] = c.dimensions;
                return next;
              });
            // Local, session-only arrangement: positions are never saved.
            const updates = changes.filter((c) => c.type === "position" && c.position);
            if (updates.length === 0) return;
            moved.current = true;
            setPositions((prev) => {
              const next = { ...prev };
              for (const c of updates) if (c.type === "position" && c.position) next[c.id] = c.position;
              return next;
            });
          }}
          nodesConnectable={false}
          edgesFocusable
          elementsSelectable
          deleteKeyCode={null}
          fitViewOptions={{ padding: 0.12 }}
          onNodeClick={(_e, n) => onSelectTable(n.id)}
          onEdgeClick={(_e, e) => onSelectRelationship(e.id)}
          onPaneClick={() => {
            onSelectTable(null);
            onSelectRelationship(null);
            onPaneClick?.();
          }}
        />
      </Box>
      <Popover
        open={!!legendAnchor}
        anchorEl={legendAnchor}
        onClose={() => setLegendAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        container={fullscreen ? hostRef.current : undefined}
      >
        <DiagramLegend />
      </Popover>
    </Box>
  );
}
