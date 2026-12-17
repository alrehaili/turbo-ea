import { useMemo } from "react";
import { Link as RouterLink, useParams } from "react-router";
import { Alert, Box, Button, Stack, Typography } from "@mui/material";
import { ReactFlowProvider } from "@xyflow/react";
import { useTranslation } from "react-i18next";
import { useApiQuery } from "@/hooks/useApiQuery";
import type { DmPublishedRevision } from "@/types";
import LinkifiedText from "@/components/LinkifiedText";
import ErdCanvas from "../ErdCanvas";
import { ConceptNode, ContextNode, GroupNode } from "./ConceptualNodes";
import SemanticEdge from "./SemanticEdge";
import { capturedContent } from "./revisionSnapshot";
import { projectConceptual } from "./conceptualProjection";

const nodeTypes = { dmConcept: ConceptNode, dmContext: ContextNode, dmGroup: GroupNode };
const edgeTypes = { dmSemantic: SemanticEdge };

function Viewer({ modelId, number }: { modelId: string; number: string }) {
  const { t } = useTranslation("diagrams");
  const query = useApiQuery<DmPublishedRevision>(`/data-models/${modelId}/revisions/${number}`);
  const revision = query.data;
  const live = revision?.semantic.live_card_labels;
  const projected = useMemo(
    () =>
      revision && revision.semantic.kind === "conceptual"
        ? projectConceptual(
            capturedContent(revision.semantic),
            revision.views[0] ?? { id: "snapshot", name: "", elements: {}, view_revision: 0 },
          )
        : null,
    [revision],
  );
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
            date: revision.published_at ?? "",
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
      {projected && (
        <Box sx={{ flex: 1, minHeight: 300 }}>
          <ErdCanvas
            nodes={projected.nodes.map((node) => ({ ...node, draggable: false, connectable: false }))}
            edges={projected.edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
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
