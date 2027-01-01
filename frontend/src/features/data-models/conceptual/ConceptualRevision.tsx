import { useMemo, useState } from "react";
import { Link as RouterLink, useParams } from "react-router";
import { Alert, Box, Button, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { ReactFlowProvider } from "@xyflow/react";
import { useTranslation } from "react-i18next";
import { useApiQuery } from "@/hooks/useApiQuery";
import type { DmPublishedRevision } from "@/types";
import LinkifiedText from "@/components/LinkifiedText";
import ErdCanvas, { ERD_NODE_TYPES, ERD_EDGE_TYPES } from "../ErdCanvas";
import { project } from "../erdProjection";
import { ConceptNode, ContextNode, GroupNode } from "./ConceptualNodes";
import SemanticEdge from "./SemanticEdge";
import { capturedContent } from "./revisionSnapshot";
import { conceptualLayout } from "./conceptualLayout";
import { projectConceptual } from "./conceptualProjection";
import { placeEdgeLabels } from "./edgeLabels";

const nodeTypes = { dmConcept: ConceptNode, dmContext: ContextNode, dmGroup: GroupNode };
const edgeTypes = { dmSemantic: SemanticEdge };

function Viewer({ modelId, number }: { modelId: string; number: string }) {
  const { t } = useTranslation("diagrams");
  const query = useApiQuery<DmPublishedRevision>(`/data-models/${modelId}/revisions/${number}`);
  const revision = query.data;
  const live = revision?.semantic.live_card_labels;
  const [viewId, setViewId] = useState("");
  const projected = useMemo(() => {
    if (!revision) return null;
    const content = { ...capturedContent(revision.semantic), revision: revision.source_revision, descriptions: revision.semantic.descriptions ?? {} };
    const view = revision.views.find((v) => v.id === viewId) ?? revision.views[0] ?? { id: "snapshot", name: "", elements: {}, view_revision: 0 };
    if (revision.semantic.kind !== "conceptual") return project(content, view);
    // Nothing was placed when it was published: there is no layout to keep, so draw a readable one.
    const elements = Object.keys(view.elements).length ? view.elements : conceptualLayout(content, true);
    const { nodes, edges } = projectConceptual(content, { ...view, elements });
    return { nodes, edges: placeEdgeLabels(nodes, edges) };
  }, [revision, viewId]);
  return (
    <Stack spacing={1} sx={{ height: "calc(100dvh - 112px)" }}>
      <Button component={RouterLink} to={`/data-models/${modelId}`} sx={{ alignSelf: "start" }}>
        {t("dataModels.setup.backToDraft")}
      </Button>
      {query.error && <Alert severity="error">{query.error.message}</Alert>}
      {query.loading && <Typography role="status">{t("dataModels.conceptual.loadingInventory")}</Typography>}
      {revision && (
        <Alert severity="info">
          {t("dataModels.setup.revisionBanner", {
            n: revision.number,
            date: revision.published_at ? new Date(revision.published_at).toLocaleString() : "—",
            publisher: revision.published_by_name ?? t("dataModels.conceptual.notRecorded"),
          })}
        </Alert>
      )}
      {revision &&
        live &&
        Object.entries(revision.semantic.card_labels ?? {}).map(([id, captured]) => {
          const current = live[id];
          const active = current?.status === "ACTIVE";
          if (active && current.name === captured.name) return null;
          return (
            <Typography key={id} variant="caption">
              <LinkifiedText text={captured.name} /> —{" "}
              {active
                ? t("dataModels.setup.inventoryNow", { name: current.name })
                : t("dataModels.setup.cardRemoved")}
            </Typography>
          );
        })}
      {revision && revision.views.length > 0 && <TextField select size="small" label={t("dataModels.release.view")} value={viewId || revision.views[0].id} onChange={(e) => setViewId(e.target.value)}>
        {revision.views.map((v) => <MenuItem key={v.id} value={v.id}>{v.name}</MenuItem>)}
      </TextField>}
      {revision && Object.keys((revision.views.find((v) => v.id === viewId) ?? revision.views[0])?.elements ?? {}).length === 0 && <Alert severity="info">{t("dataModels.release.emptyView")}</Alert>}
      {projected && (
        <Box sx={{ flex: 1, minHeight: 300 }}>
          <ErdCanvas
            nodes={projected.nodes.filter((node) => revision?.semantic.kind === "conceptual" || !node.data.stub).map((node) => ({ ...node, data: { ...node.data, readOnly: true }, draggable: false, connectable: false }))}
            edges={projected.edges.filter((edge) => revision?.semantic.kind === "conceptual" || (projected.nodes.some((n) => n.id === edge.source && !n.data.stub) && projected.nodes.some((n) => n.id === edge.target && !n.data.stub)))}
            nodeTypes={revision?.semantic.kind === "conceptual" ? nodeTypes : ERD_NODE_TYPES}
            edgeTypes={revision?.semantic.kind === "conceptual" ? edgeTypes : ERD_EDGE_TYPES}
            nodesDraggable={false}
            nodesConnectable={false}
            edgesReconnectable={false}
            deleteKeyCode={null}
          />
        </Box>
      )}
      {revision && !projected && <Alert severity="warning">{t("dataModels.setup.conceptualRevisionsOnly")}</Alert>}
    </Stack>
  );
}

export default function ConceptualRevision() {
  const { id, number } = useParams();
  return id && number ? (
    <ReactFlowProvider>
      <Viewer modelId={id} number={number} />
    </ReactFlowProvider>
  ) : null;
}
