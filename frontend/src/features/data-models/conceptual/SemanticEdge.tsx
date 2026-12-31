/**
 * A persisted Level 1 relationship on the canvas (proposal §13).
 *
 * - Its own curve, offset from any other relationship on the same pair.
 * - An arrowhead at the target when it is directed; none when it is not.
 * - Dashed when it reaches a context card.
 * - A cardinality at an end only when one was stated, and only between two
 *   concepts: an unstated end shows nothing — never 0..* (G1-F2).
 * - A small badge when it was accepted from the inventory; a manual one has
 *   none. The badge says so when the inventory source is no longer available.
 */
import { memo, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Tooltip from "@mui/material/Tooltip";
import { useTheme } from "@mui/material/styles";
import { EdgeLabelRenderer, useInternalNode, type Edge, type EdgeProps } from "@xyflow/react";
import MaterialSymbol from "@/components/MaterialSymbol";
import { curveBetween, type SemanticEdgeData } from "./conceptualProjection";

/**
 * Centred on a point of the canvas. Inline, not ``sx``: the canvas is never
 * mirrored, but the right-to-left plugin turns a ``translate`` in ``sx`` around
 * and would put every label outside the diagram.
 */
const at = ({ x, y }: { x: number; y: number }): CSSProperties => ({
  position: "absolute",
  left: 0,
  top: 0,
  transform: `translate(-50%, -50%) translate(${x}px, ${y}px)`,
});

function rectOf(node: ReturnType<typeof useInternalNode>) {
  if (!node) return null;
  const { x, y } = node.internals.positionAbsolute;
  return { x, y, width: node.measured.width ?? 0, height: node.measured.height ?? 0 };
}

/** A point ``by`` along the line from ``from`` towards ``to``. */
function towards(from: { x: number; y: number }, to: { x: number; y: number }, by: number) {
  const len = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  return { x: from.x + ((to.x - from.x) / len) * by, y: from.y + ((to.y - from.y) / len) * by };
}

function SemanticEdgeImpl({ id, source, target, data, selected }: EdgeProps<Edge<SemanticEdgeData>>) {
  const { t } = useTranslation("diagrams");
  const theme = useTheme();
  const a = rectOf(useInternalNode(source));
  const b = rectOf(useInternalNode(target));
  if (!a || !b || !data || !a.width || !b.width) return null;
  const { path, label, start, end } = curveBetween(a, b, data.offset);
  const stroke = selected ? theme.palette.primary.main : theme.palette.text.secondary;
  const markerId = `dm-arrow-${id}`;
  const stated = data.betweenConcepts && (data.sourceCardinality || data.targetCardinality);
  const tip = [
    data.reverseName ? t("dataModels.conceptual.reverseReads", { name: data.reverseName }) : null,
    data.betweenConcepts && !stated ? t("dataModels.conceptual.cardinalityNotStated") : null,
    data.origin === "inventory"
      ? data.provenanceUnavailable
        ? t("dataModels.conceptual.inventorySourceUnavailable")
        : t("dataModels.conceptual.fromInventory")
      : t("dataModels.conceptual.manualRelationship"),
  ]
    .filter(Boolean)
    .join(" · ");
  // Above the line, so it never covers the relationship's name between two close concepts.
  const beside = (p: { x: number; y: number }) => ({ x: p.x, y: p.y - 18 });
  const cardinalityAt = (point: { x: number; y: number }, other: { x: number; y: number }, value: string | null) =>
    value ? (
      <Box
        style={at(beside(towards(point, other, 22)))}
        sx={{
          fontSize: 11,
          fontWeight: 700,
          px: 0.5,
          borderRadius: 0.5,
          bgcolor: "background.paper",
          color: "text.primary",
          pointerEvents: "none",
        }}
      >
        {value}
      </Box>
    ) : null;
  return (
    <>
      {data.directed && (
        <defs>
          <marker id={markerId} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill={stroke} />
          </marker>
        </defs>
      )}
      {/* A wide transparent twin makes the thin line easy to click. */}
      <path d={path} fill="none" stroke="transparent" strokeWidth={14} className="react-flow__edge-interaction" />
      <path
        d={path}
        fill="none"
        stroke={stroke}
        strokeWidth={selected ? 2.5 : 1.5}
        strokeDasharray={data.touchesContext ? "6 4" : undefined}
        markerEnd={data.directed ? `url(#${markerId})` : undefined}
        className="react-flow__edge-path"
        data-testid={`semantic-edge-${data.relationshipId}`}
      />
      <EdgeLabelRenderer>
        <Tooltip title={tip} describeChild>
          <Box
            className="nodrag nopan"
            style={at(label)}
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 0.5,
              px: 0.75,
              py: 0.25,
              borderRadius: 1,
              fontSize: 12,
              bgcolor: "background.paper",
              border: 1,
              borderColor: selected ? "primary.main" : "divider",
              pointerEvents: "all",
              maxWidth: 220,
            }}
          >
            <Box component="span" dir="auto" sx={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {data.name}
            </Box>
            {data.origin === "inventory" && (
              <Box
                component="span"
                aria-label={
                  data.provenanceUnavailable
                    ? t("dataModels.conceptual.inventorySourceUnavailable")
                    : t("dataModels.conceptual.fromInventory")
                }
                sx={{ display: "flex", color: data.provenanceUnavailable ? "warning.main" : "info.main" }}
              >
                <MaterialSymbol icon={data.provenanceUnavailable ? "link_off" : "inventory_2"} size={14} />
              </Box>
            )}
          </Box>
        </Tooltip>
        {data.betweenConcepts && cardinalityAt(start, end, data.sourceCardinality)}
        {data.betweenConcepts && cardinalityAt(end, start, data.targetCardinality)}
      </EdgeLabelRenderer>
    </>
  );
}

export default memo(SemanticEdgeImpl);
