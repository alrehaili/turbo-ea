/**
 * A foreign key on the read-only explorer canvas, in Crow's Foot notation.
 *
 * The child end: the source's child maximum (bar = one, foot = many) and a
 * zero minimum (a foreign key never forces a parent row to have children).
 * The parent end: maximum one; its minimum is what the child columns'
 * nullability says — bar (mandatory), circle (optional) or a "?" when the
 * source does not say. Parallel keys between the same tables take apart.
 *
 * A key touching the selected table is drawn in the primary colour and the
 * others fade; the optional label names the mapped columns, as the source
 * reported them.
 */
import { memo } from "react";
import { useTranslation } from "react-i18next";
import { useTheme } from "@mui/material/styles";
import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, Position, type Edge, type EdgeProps } from "@xyflow/react";
import type { CatalogGraphRelationship } from "@/types";
import { markerPath } from "../CrowsFootEdge";
import type { PhysicalEdgeData } from "./catalogGraphAdapter";

function outward(pos: Position): [number, number] {
  if (pos === Position.Left) return [-1, 0];
  if (pos === Position.Right) return [1, 0];
  if (pos === Position.Top) return [0, -1];
  return [0, 1];
}

/** The sentence a screen reader hears and the inspector shows. */
export function describeFk(
  r: CatalogGraphRelationship,
  childName: string,
  parentName: string,
  t: (k: string, o?: Record<string, unknown>) => string,
): string {
  const optionality = t(`dataModels.catalog.optionality.${r.parent_optionality}`);
  const childMax = t(`dataModels.catalog.childMax.${r.child_max}`);
  return t("dataModels.catalog.fkSentence", {
    child: childName,
    childColumns: r.child_columns.join(", "),
    parent: parentName,
    parentColumns: r.parent_columns.join(", "),
    optionality,
    childMax,
  });
}

function PhysicalFkEdge(props: EdgeProps<Edge<PhysicalEdgeData>>) {
  const { t } = useTranslation("diagrams");
  const theme = useTheme();
  const { id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, selected } = props;
  if (!data) return null;
  const r = data.relationship;
  const [path, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    offset: 24 + r.parallel_index * 10,
  });
  const strong = selected || data.highlighted;
  const color = strong ? theme.palette.primary.main : theme.palette.text.secondary;
  const width = selected ? 3 : data.highlighted ? 2.25 : 1.5;
  const faded = data.dimmed && !selected;
  const opacity = faded ? 0.4 : 1;
  // Keys between the same two tables share a midpoint: their labels stack instead of overlapping.
  const labelDy = r.parallel_index * 20;
  const child = markerPath(sourceX, sourceY, sourcePosition, r.child_max === "many" ? "zero-many" : "zero-one");
  const parentKnown = r.parent_optionality !== "unknown";
  const parent = markerPath(
    targetX,
    targetY,
    targetPosition,
    r.parent_optionality === "mandatory" ? "one-one" : "zero-one", // unknown: max bar only, "?" instead of a circle
  );
  const [dx, dy] = outward(targetPosition);
  const description = describeFk(r, data.childName, data.parentName, t);
  return (
    <g
      role="img"
      aria-label={description}
      data-relationship-id={r.id}
      data-parent-optionality={r.parent_optionality}
      data-highlighted={data.highlighted ? "true" : undefined}
      opacity={opacity}
    >
      <title>{description}</title>
      <BaseEdge id={id} path={path} interactionWidth={18} style={{ stroke: color, strokeWidth: width }} />
      <g stroke={color} strokeWidth={width} fill="none">
        <path d={child.d} />
        {child.circle && <circle cx={child.circle[0]} cy={child.circle[1]} r={4} fill={theme.palette.background.paper} />}
      </g>
      <g stroke={color} strokeWidth={width} fill="none">
        <path d={parent.d} />
        {parentKnown && parent.circle && (
          <circle cx={parent.circle[0]} cy={parent.circle[1]} r={4} fill={theme.palette.background.paper} />
        )}
      </g>
      {!parentKnown && (
        <text
          x={targetX + dx * 22}
          y={targetY + dy * 22 + 4}
          textAnchor="middle"
          fontSize={12}
          fontWeight={700}
          fill={theme.palette.warning.main}
          data-testid="fk-unknown-optionality"
        >
          ?
        </text>
      )}
      {/* A faded key keeps its line but not its label, so the selected table's labels stay readable. */}
      {data.showLabel && !faded && (
        <EdgeLabelRenderer>
          <div
            className="nodrag nopan"
            data-testid="fk-label"
            dir="ltr"
            style={{
              position: "absolute",
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY + labelDy}px)`,
              pointerEvents: "none",
              fontSize: 11,
              fontFamily: "monospace",
              padding: "1px 6px",
              borderRadius: 4,
              border: `1px solid ${strong ? theme.palette.primary.main : theme.palette.divider}`,
              background: theme.palette.background.paper,
              color: strong ? theme.palette.primary.main : theme.palette.text.secondary,
              whiteSpace: "nowrap",
            }}
          >
            {r.child_columns.join(", ")} → {r.parent_columns.join(", ")}
          </div>
        </EdgeLabelRenderer>
      )}
    </g>
  );
}

export default memo(PhysicalFkEdge);
