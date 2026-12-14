import { memo } from "react";
import { useTranslation } from "react-i18next";
import { useTheme } from "@mui/material/styles";
import {
  BaseEdge,
  EdgeLabelRenderer,
  getSmoothStepPath,
  Position,
  type EdgeProps,
  type Edge,
} from "@xyflow/react";
import type { CrowsFootEnd, RelationshipEdgeData } from "./erdProjection";

/** Unit vector pointing from the node out along the line. */
function outward(pos: Position): [number, number] {
  switch (pos) {
    case Position.Left:
      return [-1, 0];
    case Position.Right:
      return [1, 0];
    case Position.Top:
      return [0, -1];
    default:
      return [0, 1];
  }
}

/**
 * Crow's Foot marker at one end. Nearest the entity: the maximum (bar = one,
 * foot = many); further out: the minimum (circle = zero, bar = one).
 */
export function markerPath(x: number, y: number, pos: Position, end: CrowsFootEnd) {
  const [dx, dy] = outward(pos);
  const [px, py] = [-dy, dx]; // perpendicular
  const at = (d: number, s = 0) => [x + dx * d + px * s, y + dy * d + py * s] as const;
  const bar = (d: number) => {
    const [ax, ay] = at(d, -7);
    const [bx, by] = at(d, 7);
    return `M${ax},${ay} L${bx},${by}`;
  };
  const [min, max] = end.split("-") as ["zero" | "one", "one" | "many"];
  const parts: string[] = [];
  if (max === "many") {
    const [tx, ty] = at(14);
    const [lx, ly] = at(0, -8);
    const [rx, ry] = at(0, 8);
    const [cx, cy] = at(0);
    parts.push(`M${tx},${ty} L${lx},${ly} M${tx},${ty} L${cx},${cy} M${tx},${ty} L${rx},${ry}`);
  } else {
    parts.push(bar(8));
  }
  const circle = min === "zero" ? at(22) : null;
  if (min === "one") parts.push(bar(19));
  return { d: parts.join(" "), circle };
}

function CrowsFootEdge(props: EdgeProps<Edge<RelationshipEdgeData>>) {
  const { t } = useTranslation("diagrams");
  const theme = useTheme();
  const {
    id,
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    data,
    selected,
  } = props;
  const [path, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    offset: 28,
  });
  if (!data) return null;
  const color = selected ? theme.palette.primary.main : theme.palette.text.secondary;
  const width = selected ? 2.25 : 1.5;
  const child = markerPath(sourceX, sourceY, sourcePosition, data.childEnd);
  // Unknown minimum: the maximum's mark only, and "?" where the circle or bar would be.
  const parentEnd = data.parentUnknown
    ? (data.parentEnd.replace(/^one-/, "zero-") as CrowsFootEnd)
    : data.parentEnd;
  const parent = markerPath(targetX, targetY, targetPosition, parentEnd);
  const [dx, dy] = outward(targetPosition);
  return (
    <g
      role="img"
      aria-label={data.description}
      data-relationship-id={data.relationshipId}
      data-parent-unknown={data.parentUnknown ? "true" : undefined}
    >
      <title>{data.description}</title>
      <BaseEdge
        id={id}
        path={path}
        style={{
          stroke: color,
          strokeWidth: width,
          strokeDasharray: data.identifying ? undefined : "6 4",
        }}
      />
      {[child, parent].map((m, i) => (
        <g key={i} stroke={color} strokeWidth={width} fill="none">
          <path d={m.d} />
          {m.circle && !(i === 1 && data.parentUnknown) && (
            <circle cx={m.circle[0]} cy={m.circle[1]} r={4} fill={theme.palette.background.paper} />
          )}
        </g>
      ))}
      {data.parentUnknown && (
        <text
          x={targetX + dx * 22}
          y={targetY + dy * 22 + 4}
          textAnchor="middle"
          fontSize={12}
          fontWeight={700}
          fill={theme.palette.warning.main}
          data-testid="dm-unknown-optionality"
        >
          <title>{t("dataModels.physical.optionalityUnknown")}</title>?
        </text>
      )}
      <EdgeLabelRenderer>
        <div
          dir="auto"
          style={{
            position: "absolute",
            transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
            fontSize: 11,
            padding: "1px 6px",
            borderRadius: 4,
            background: theme.palette.background.paper,
            border: `1px solid ${theme.palette.divider}`,
            color: theme.palette.text.primary,
            pointerEvents: "none",
          }}
        >
          {data.name}
          {data.columns > 1 ? ` (${data.columns})` : ""}
        </div>
      </EdgeLabelRenderer>
    </g>
  );
}

export default memo(CrowsFootEdge);
