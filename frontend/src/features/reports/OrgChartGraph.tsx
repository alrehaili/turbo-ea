/**
 * The organization hierarchy as a chart: pan and zoom, open and close a unit,
 * go to its card. It draws the parent links the list draws and stores nothing —
 * what is open and where the canvas stands last as long as the visit.
 */
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import Link from "@mui/material/Link";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { useTheme } from "@mui/material/styles";
import {
  Background,
  ControlButton,
  Controls,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import MaterialSymbol from "@/components/MaterialSymbol";
import { STATUS_COLORS } from "@/theme/tokens";
import type { Card } from "@/types";
import {
  ORG_NODE_HEIGHT,
  ORG_NODE_WIDTH,
  initialLevels,
  layoutOrgChart,
  openToLevel,
  orgNodeIcon,
  orgNodeKind,
  treeDepth,
  type TreeNode,
} from "./orgChart";

type UnitNode = Node<
  { card: Card; kind: string; below: number; open: boolean; onToggle: (id: string) => void },
  "unit"
>;

const FIT = { padding: 0.1, maxZoom: 1 };
const MIN_ZOOM = 0.1;
const HIDDEN_HANDLE = { opacity: 0, pointerEvents: "none" } as const;

function OrgUnitNode({ data }: NodeProps<UnitNode>) {
  const { t } = useTranslation("reports");
  const { card, kind, below, open, onToggle } = data;
  const toggleLabel = open
    ? t("orgChart.collapse", { name: card.name })
    : t("orgChart.expand", { name: card.name, number: below });
  return (
    <Paper
      variant="outlined"
      // The canvas is always laid out left to right; the text follows its language.
      dir="auto"
      sx={{
        width: ORG_NODE_WIDTH,
        height: ORG_NODE_HEIGHT,
        display: "flex",
        alignItems: "center",
        gap: 1,
        px: 1.25,
        position: "relative",
        // React Flow switches the pointer off on a node that is neither dragged nor selected.
        pointerEvents: "all",
      }}
    >
      <Handle type="target" id="top" position={Position.Top} style={HIDDEN_HANDLE} />
      <Handle type="target" id="side" position={Position.Left} style={HIDDEN_HANDLE} />
      <Box sx={{ display: "flex", color: "primary.main" }}>
        <MaterialSymbol icon={orgNodeIcon(orgNodeKind(card))} size={20} />
      </Box>
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Tooltip title={card.name}>
          <Link
            component={RouterLink}
            to={`/cards/${card.id}`}
            underline="hover"
            variant="body2"
            className="nodrag nopan"
            sx={{
              fontWeight: 600,
              lineHeight: 1.25,
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
            }}
          >
            {card.name}
          </Link>
        </Tooltip>
        {kind && (
          <Typography variant="caption" color="text.secondary" noWrap component="div">
            {kind}
          </Typography>
        )}
      </Box>
      {below > 0 && (
        <Tooltip title={toggleLabel}>
          <ButtonBase
            className="nodrag nopan"
            aria-label={toggleLabel}
            aria-expanded={open}
            onClick={() => onToggle(card.id)}
            sx={{
              flexShrink: 0,
              px: 0.5,
              py: 0.25,
              borderRadius: 1,
              color: "text.secondary",
              bgcolor: "action.hover",
              "&:hover": { bgcolor: "action.selected" },
              "&.Mui-focusVisible": { outline: "2px solid", outlineColor: "primary.main" },
            }}
          >
            <Typography variant="caption">{below}</Typography>
            <MaterialSymbol icon={open ? "expand_less" : "expand_more"} size={18} />
          </ButtonBase>
        </Tooltip>
      )}
      {/* Off centre, so a column of units hangs from its parent's starting edge. */}
      <Handle type="source" id="column" position={Position.Bottom} style={{ ...HIDDEN_HANDLE, left: 16 }} />
      <Handle type="source" id="row" position={Position.Bottom} style={HIDDEN_HANDLE} />
    </Paper>
  );
}

const NODE_TYPES = { unit: OrgUnitNode };

interface Props {
  roots: TreeNode[];
  /** How many units there are, which decides how much opens at first. */
  units: number;
  kindOf: (card: Card) => string;
}

function OrgChartCanvas({ roots, units, kindOf }: Props) {
  const { t } = useTranslation("reports");
  const theme = useTheme();
  const { fitView, zoomIn, zoomOut, getViewport, setViewport } = useReactFlow();
  const depth = treeDepth(roots);
  /** Null once a unit was opened or closed by hand. */
  const [levels, setLevels] = useState<number | null>(() => initialLevels(roots, units));
  const [open, setOpen] = useState<ReadonlySet<string>>(() =>
    openToLevel(roots, initialLevels(roots, units)),
  );
  const placed = useMemo(() => layoutOrgChart(roots, open), [roots, open]);

  const onToggle = useCallback(
    (id: string) => {
      const next = new Set(open);
      if (!next.delete(id)) next.add(id);
      setOpen(next);
      setLevels(null);
      // The unit that was clicked stays under the pointer while the rest moves.
      const at = (list: typeof placed) => list.find((p) => p.node.card.id === id);
      const [before, after] = [at(placed), at(layoutOrgChart(roots, next))];
      if (!before || !after) return;
      const view = getViewport();
      void setViewport({
        ...view,
        x: view.x + (before.x - after.x) * view.zoom,
        y: view.y + (before.y - after.y) * view.zoom,
      });
    },
    [open, placed, roots, getViewport, setViewport],
  );

  const nodes = useMemo<UnitNode[]>(
    () =>
      placed.map(({ node, open: isOpen, x, y }) => ({
        id: node.card.id,
        type: "unit",
        position: { x, y },
        width: ORG_NODE_WIDTH,
        height: ORG_NODE_HEIGHT,
        data: {
          card: node.card,
          kind: kindOf(node.card),
          below: node.children.length,
          open: isOpen,
          onToggle,
        },
      })),
    [placed, kindOf, onToggle],
  );
  const edges = useMemo<Edge[]>(
    () =>
      placed.flatMap(({ node, parentId, stacked }) =>
        parentId
          ? [
              {
                id: `${parentId}-${node.card.id}`,
                source: parentId,
                target: node.card.id,
                sourceHandle: stacked ? "column" : "row",
                targetHandle: stacked ? "side" : "top",
                type: "smoothstep",
                focusable: false,
                style: { stroke: STATUS_COLORS.neutral, strokeWidth: 1.5 },
              },
            ]
          : [],
      ),
    [placed],
  );

  return (
    <>
      <TextField
        select
        size="small"
        label={t("orgChart.levels")}
        value={levels ?? "custom"}
        onChange={(e) => {
          const next = Number(e.target.value);
          setLevels(next);
          setOpen(openToLevel(roots, next));
          // After the new units are on the canvas.
          setTimeout(() => void fitView(FIT), 50);
        }}
        sx={{ minWidth: 160, mb: 1.5 }}
      >
        {levels === null && (
          <MenuItem value="custom" disabled>
            {t("orgChart.customLevels")}
          </MenuItem>
        )}
        {Array.from({ length: depth }, (_, i) => (
          <MenuItem key={i + 1} value={i + 1}>
            {i + 1 === depth ? t("orgChart.allLevels") : i + 1}
          </MenuItem>
        ))}
      </TextField>
      <Paper
        variant="outlined"
        dir="ltr"
        data-testid="org-chart-canvas"
        sx={{ height: "calc(100vh - 300px)", minHeight: 420, overflow: "hidden" }}
      >
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          fitView
          fitViewOptions={FIT}
          minZoom={MIN_ZOOM}
          maxZoom={2}
          onlyRenderVisibleElements
          nodesDraggable={false}
          nodesConnectable={false}
          nodesFocusable={false}
          elementsSelectable={false}
          proOptions={{ hideAttribution: true }}
          colorMode={theme.palette.mode}
        >
          <Background gap={16} size={1} />
          <Controls showInteractive={false} showZoom={false} showFitView={false}>
            <ControlButton
              title={t("dependency.zoomIn")}
              aria-label={t("dependency.zoomIn")}
              onClick={() => void zoomIn({ duration: 200 })}
            >
              <MaterialSymbol icon="add" size={18} />
            </ControlButton>
            <ControlButton
              title={t("dependency.zoomOut")}
              aria-label={t("dependency.zoomOut")}
              onClick={() => void zoomOut({ duration: 200 })}
            >
              <MaterialSymbol icon="remove" size={18} />
            </ControlButton>
            <ControlButton
              title={t("orgChart.fit")}
              aria-label={t("orgChart.fit")}
              onClick={() => void fitView({ ...FIT, duration: 300 })}
            >
              <MaterialSymbol icon="fit_screen" size={18} />
            </ControlButton>
          </Controls>
        </ReactFlow>
      </Paper>
    </>
  );
}

export default function OrgChartGraph(props: Props) {
  return (
    <ReactFlowProvider>
      <OrgChartCanvas {...props} />
    </ReactFlowProvider>
  );
}
