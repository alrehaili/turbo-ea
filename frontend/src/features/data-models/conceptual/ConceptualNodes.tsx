/**
 * The Level 1 canvas nodes (proposal §13): a concept is a solid box in the
 * data layer's colour; a context card an outlined box in its own card type's
 * colour and icon, so organisational, service and application context read
 * apart; a group a frame behind its concepts. Context is never drawn as an
 * entity.
 *
 * Each node has one invisible handle at its centre. The edges ignore it for
 * geometry — they end on the border (``curveBetween``) — but React Flow needs
 * a handle on both ends to draw an edge at all.
 */
import { memo } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { alpha, useTheme } from "@mui/material/styles";
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useReadableColor } from "@/hooks/useReadableColor";
import { useTypeLabel } from "@/hooks/useResolveLabel";
import { LAYER_COLORS } from "@/theme";
import {
  CONCEPT_HEIGHT,
  CONCEPT_WIDTH,
  CONTEXT_HEIGHT,
  CONTEXT_WIDTH,
  FRAME_TITLE,
  type ConceptNodeData,
  type ContextNodeData,
  type GroupNodeData,
} from "./conceptualProjection";

const CONCEPT_COLOR = LAYER_COLORS.Data;

const hiddenHandle = { opacity: 0, width: 1, height: 1, minWidth: 1, minHeight: 1, border: 0, pointerEvents: "none" } as const;

function CentreHandles() {
  return (
    <>
      <Handle type="target" position={Position.Top} style={{ ...hiddenHandle, top: "50%", left: "50%" }} isConnectable={false} />
      <Handle type="source" position={Position.Top} style={{ ...hiddenHandle, top: "50%", left: "50%" }} isConnectable={false} />
    </>
  );
}

/** Read by assistive technology, never drawn. */
const VISUALLY_HIDDEN = {
  position: "absolute",
  // A bare 1 in sx means 100%, so the pixel unit is spelled out.
  width: "1px",
  height: "1px",
  p: 0,
  m: "-1px",
  overflow: "hidden",
  clip: "rect(0 0 0 0)",
  whiteSpace: "nowrap",
  border: 0,
} as const;

function ConceptNodeImpl({ data, selected }: NodeProps<Node<ConceptNodeData>>) {
  const { t } = useTranslation("diagrams");
  const readable = useReadableColor();
  const draft = !data.card;
  return (
    <Box
      data-testid={`concept-${data.entityId}`}
      sx={{
        position: "relative",
        width: CONCEPT_WIDTH,
        height: CONCEPT_HEIGHT,
        display: "flex",
        flexDirection: "column",
        px: 1.5,
        py: 1,
        borderRadius: 2,
        // The wash sits on an opaque paper, so no line shows through the text.
        bgcolor: "background.paper",
        backgroundImage: (th) => `linear-gradient(${alpha(CONCEPT_COLOR, th.palette.mode === "dark" ? 0.35 : 0.14)}, ${alpha(CONCEPT_COLOR, th.palette.mode === "dark" ? 0.35 : 0.14)})`,
        border: 2,
        borderColor: selected || data.related ? "primary.main" : readable(CONCEPT_COLOR),
        // A draft concept is not in the inventory yet: the border says so too.
        borderStyle: draft ? "dashed" : "solid",
        boxShadow: selected || data.related ? 3 : 1,
      }}
    >
      <CentreHandles />
      {data.connectionRole && <Chip size="small" color="primary" label={t(`dataModels.conceptual.${data.connectionRole}`)} sx={{ position: "absolute", top: -14, insetInlineStart: 8, height: 22, pointerEvents: "none" }} />}
      <Box sx={{ display: "flex", alignItems: "flex-start", gap: 0.5 }}>
        <Typography variant="subtitle2" sx={{ fontWeight: 700, lineHeight: 1.3, flex: 1, minWidth: 0 }} dir="auto" noWrap title={data.name}>
          {data.name}
        </Typography>
        <Tooltip title={t(draft ? "dataModels.conceptual.draftConcept" : "dataModels.conceptual.inventoryConcept")}>
          <Box component="span" aria-hidden sx={{ display: "flex", color: "text.secondary" }}>
            <MaterialSymbol icon={draft ? "draft" : "inventory_2"} size={16} />
          </Box>
        </Tooltip>
      </Box>
      <Tooltip title={data.definition?.trim() || t("dataModels.conceptualUx.noDefinition")}>
        <Typography variant="body2" dir="auto" sx={{ mt: 0.5, lineHeight: "18px", height: 54, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflowWrap: "anywhere", color: data.definition?.trim() ? "text.primary" : "text.secondary" }}>
          {data.definition?.trim() || t("dataModels.conceptualUx.noDefinition")}
        </Typography>
      </Tooltip>
      {/* The dashed border shows a draft only to sighted readers; say it in text too. */}
      <Box component="span" sx={VISUALLY_HIDDEN}>
        {draft ? t("dataModels.conceptual.draftConcept") : t("dataModels.conceptual.inventoryConcept")}
      </Box>
    </Box>
  );
}

function ContextNodeImpl({ data, selected }: NodeProps<Node<ContextNodeData>>) {
  const { t } = useTranslation("diagrams");
  const { types } = useMetamodel();
  const typeLabel = useTypeLabel();
  const theme = useTheme();
  const readable = useReadableColor();
  const ct = data.type ? types.find((x) => x.key === data.type) : undefined;
  // The card type's own colour and icon come from the metamodel (data, not code).
  const color = ct?.color ? readable(ct.color) : theme.palette.text.secondary;
  const name = data.name ?? t("dataModels.conceptual.unavailableCard");
  return (
    <Box
      data-testid={`context-${data.contextId}`}
      sx={{
        position: "relative",
        width: CONTEXT_WIDTH,
        minHeight: CONTEXT_HEIGHT,
        px: 1.25,
        py: 0.75,
        borderRadius: 1,
        bgcolor: "background.paper",
        border: 2,
        borderStyle: "dashed",
        borderColor: selected || data.related ? "primary.main" : color,
        boxShadow: selected || data.related ? 3 : 0,
        opacity: data.missing ? 0.7 : 1,
      }}
    >
      <CentreHandles />
      {data.connectionRole && <Chip size="small" color="primary" label={t(`dataModels.conceptual.${data.connectionRole}`)} sx={{ position: "absolute", top: -14, insetInlineStart: 8, height: 22, pointerEvents: "none" }} />}
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
        <Box sx={{ color, display: "flex" }}>
          <MaterialSymbol icon={ct?.icon || "category"} size={18} />
        </Box>
        <Typography variant="body2" sx={{ fontWeight: 600, flex: 1, minWidth: 0 }} noWrap dir="auto" title={name}>
          {name}
        </Typography>
        {data.role === "scope" && <Chip size="small" label={t("dataModels.conceptual.scope")} />}
      </Box>
      <Typography variant="caption" color="text.secondary" noWrap component="div">
        {ct ? typeLabel(ct) : data.type ?? ""}
        {" · "}
        {data.missing ? t("dataModels.conceptual.cardNoLongerAvailable") : t("dataModels.conceptual.context")}
      </Typography>
    </Box>
  );
}

function GroupNodeImpl({ data, selected, width, height }: NodeProps<Node<GroupNodeData>>) {
  const { t } = useTranslation("diagrams");
  return (
    <Box
      data-testid={`group-${data.groupId}`}
      sx={{
        width,
        height,
        borderRadius: 2,
        border: 1.5,
        borderStyle: "dashed",
        borderColor: selected ? "primary.main" : "divider",
        bgcolor: (th) => alpha(th.palette.text.primary, 0.03),
        // The frame is behind the concepts; only its title takes a click.
        pointerEvents: "none",
      }}
    >
      <Box
        sx={{
          height: FRAME_TITLE,
          px: 1.25,
          display: "flex",
          alignItems: "center",
          gap: 0.75,
          pointerEvents: "auto",
          cursor: "pointer",
        }}
      >
        <MaterialSymbol icon="folder_open" size={16} />
        <Typography variant="caption" sx={{ fontWeight: 700 }} noWrap dir="auto">
          {data.name}
        </Typography>
        {data.domain && (
          <Tooltip title={t("dataModels.conceptual.domainAssociation")}>
            <Chip size="small" variant="outlined" icon={<MaterialSymbol icon="domain" size={14} />} label={data.domain.name} />
          </Tooltip>
        )}
        {data.members === 0 && (
          <Typography variant="caption" color="text.secondary">
            {t("dataModels.conceptual.emptyGroup")}
          </Typography>
        )}
      </Box>
    </Box>
  );
}

export const ConceptNode = memo(ConceptNodeImpl);
export const ContextNode = memo(ContextNodeImpl);
export const GroupNode = memo(GroupNodeImpl);
