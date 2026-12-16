import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  LinearProgress,
  Stack,
  Typography,
} from "@mui/material";
import { useApiQuery } from "@/hooks/useApiQuery";
import type { DmContent, DmInventoryComparison, DmOp } from "@/types";

export default function InventoryComparisonPanel({
  modelId,
  content,
  readOnly,
  onClose,
  onRun,
}: {
  modelId: string;
  content: DmContent;
  readOnly: boolean;
  onClose: () => void;
  onRun: (ops: DmOp[]) => Promise<boolean>;
}) {
  const { t } = useTranslation("diagrams");
  const query = useApiQuery<DmInventoryComparison>(`/data-models/${modelId}/inventory-comparison`);
  const [busy, setBusy] = useState(false);
  const apply = async (ops: DmOp[]) => {
    setBusy(true);
    try {
      if (await onRun(ops)) query.refetch();
    } finally {
      setBusy(false);
    }
  };
  const endName = (end: { entity_id?: string; context_id?: string }) =>
    end.entity_id
      ? (content.entities.find((e) => e.id === end.entity_id)?.name ?? "")
      : (content.context_refs?.find((c) => c.id === end.context_id)?.card?.name ??
        t("dataModels.conceptual.unavailableCard"));
  const preserved = (id?: string) => {
    const r = content.concept_relationships?.find((x) => x.id === id);
    return r
      ? {
          name: r.name,
          reverse_name: r.reverse_name,
          definition: r.definition,
          directed: r.directed,
          source_cardinality: r.source_cardinality,
          target_cardinality: r.target_cardinality,
        }
      : {};
  };
  const blocked = readOnly || busy || query.loading || !!query.error;
  const row = (id: string, reason: string, accept: boolean) => (
    <Stack key={id} spacing={1} sx={{ py: 1 }}>
      <Typography>{content.concept_relationships?.find((r) => r.id === id)?.name}</Typography>
      <Typography variant="caption">{reason}</Typography>
      <Stack direction="row" spacing={1}>
        {accept && (
          <Button
            disabled={blocked}
            onClick={() => void apply([{ op: "concept_relationship.update", id, accept_inventory: true }])}
          >
            {t("dataModels.conceptual.acceptInventory")}
          </Button>
        )}
        <Button
          disabled={blocked}
          onClick={() => void apply([{ op: "concept_relationship.update", id, detach_inventory: true }])}
        >
          {t("dataModels.conceptual.detachInventory")}
        </Button>
      </Stack>
    </Stack>
  );
  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="md">
      <DialogTitle>{t("dataModels.conceptual.compareInventory")}</DialogTitle>
      <DialogContent>
        <Alert severity="info">{t("dataModels.conceptual.comparisonHelp")}</Alert>
        {(query.loading || busy) && <LinearProgress />}
        {query.error && (
          <Alert severity="error" action={<Button onClick={query.refetch}>{t("dataModels.retry")}</Button>}>
            {query.error.message}
          </Alert>
        )}
        {query.data && (
          <Stack spacing={1}>
            <Typography>{t("dataModels.conceptual.comparisonCounts", query.data.counts)}</Typography>
            {query.data.truncated && <Alert severity="warning">{t("dataModels.conceptual.comparisonTruncated")}</Alert>}
            {query.data.manual.map((m) => (
              <Typography key={m.relationship_id}>
                {content.concept_relationships?.find((r) => r.id === m.relationship_id)?.name} ·{" "}
                {t("dataModels.conceptual.manualRelationship")}
              </Typography>
            ))}
            {query.data.changed.map((r) =>
              row(
                r.relationship_id,
                r.reasons.map((s) => t(`dataModels.conceptual.comparisonReason.${s}`)).join(", "),
                !r.reasons.includes("endpoint_unlinked") && !r.reasons.includes("type_not_eligible"),
              ),
            )}
            {query.data.missing.map((r) =>
              row(r.relationship_id, t(`dataModels.conceptual.comparisonReason.${r.reason}`), false),
            )}
            {query.data.new.map((r) => (
              <Stack key={`${r.type}:${r.source_id}:${r.target_id}`} direction="row" alignItems="center">
                <Typography sx={{ flex: 1 }} dir="auto">
                  {endName(r.source_end)} → {r.label} → {endName(r.target_end)}
                </Typography>
                <Button
                  disabled={blocked}
                  onClick={() =>
                    void apply([
                      ...(r.matches_relationship_id
                        ? [{ op: "concept_relationship.delete", id: r.matches_relationship_id }]
                        : []),
                      {
                        op: "concept_relationship.create",
                        id: crypto.randomUUID(),
                        ...preserved(r.matches_relationship_id),
                        source_entity_id: r.source_end.entity_id ?? null,
                        source_context_id: r.source_end.context_id ?? null,
                        target_entity_id: r.target_end.entity_id ?? null,
                        target_context_id: r.target_end.context_id ?? null,
                        inventory: { type: r.type, source_id: r.source_id, target_id: r.target_id },
                      },
                    ])
                  }
                >
                  {t("dataModels.conceptual.acceptInventory")}
                </Button>
              </Stack>
            ))}
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button disabled={busy} onClick={onClose}>
          {t("dataModels.close")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
