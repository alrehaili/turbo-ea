/**
 * The inspector with nothing selected: what the model is, how far its elements
 * are linked, where an observed model was read from, and — for a physical
 * design — the database it is meant for.
 */
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import LinkifiedText from "@/components/LinkifiedText";
import MaterialSymbol from "@/components/MaterialSymbol";
import { api } from "@/api/client";
import { useDateFormat } from "@/hooks/useDateFormat";
import type { DmContent, DmModelSummary } from "@/types";
import CommitField from "./CommitField";
import type { ExplorerItem } from "./workspace/ModelExplorer";
import { errorText } from "./workspace/commandErrors";

interface Props {
  model: DmModelSummary;
  content: DmContent;
  /** Every element of the model, on the view or not. */
  elements: ExplorerItem[];
  canEdit: boolean;
  hint: string;
  onChanged: () => void;
  children?: ReactNode;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Stack direction="row" justifyContent="space-between" spacing={2}>
      <Typography variant="body2" color="text.secondary">{label}</Typography>
      <Typography variant="body2" sx={{ textAlign: "end", overflowWrap: "anywhere" }} dir="auto">{children}</Typography>
    </Stack>
  );
}

export default function ModelOverview({ model, content, elements, canEdit, hint, onChanged, children }: Props) {
  const { t } = useTranslation("diagrams");
  const { formatDate } = useDateFormat();
  const [error, setError] = useState<string | null>(null);
  const physical = model.kind === "physical";
  const observed = model.architecture_state === "observed";
  const source = model.source;
  const save = async (change: Record<string, string | null>) => {
    setError(null);
    try {
      await api.patch(`/data-models/${model.id}`, change);
      onChanged();
      return true;
    } catch (err) {
      setError(errorText(err));
      return false;
    }
  };
  const linked = elements.filter((e) => e.linked).length;
  const mapped = elements.filter((e) => e.mapped).length;
  return (
    <Stack spacing={2} sx={{ p: 2 }} data-testid="dm-model-overview">
      <Box>
        <Typography variant="subtitle2" component="h2">{t("dataModels.conceptualNav.overview")}</Typography>
        {model.description && (
          <Typography variant="body2" color="text.secondary" dir="auto"><LinkifiedText text={model.description} /></Typography>
        )}
      </Box>
      {observed && (
        <Alert severity="info" icon={<MaterialSymbol icon="travel_explore" size={20} />} data-testid="dm-provenance">
          {source
            ? t("dataModels.observedNote.model", {
                source: [source.connection, source.database, source.schema].filter(Boolean).join(" · "),
                date: source.fetched_at ? formatDate(source.fetched_at) : "—",
              })
            : t("dataModels.reverse.observedHelp")}
        </Alert>
      )}
      <Stack spacing={0.5}>
        <Row label={t(physical ? "dataModels.physicalUi.tables" : "dataModels.entities")}>{elements.length}</Row>
        <Row label={t("dataModels.explorer.linked")}>{linked}</Row>
        <Row label={t(`dataModels.overview.mapped.${physical ? "physical" : "logical"}`)}>{mapped}</Row>
        <Row label={t("dataModels.relationships")}>{content.relationships.length}</Row>
        {model.owner && <Row label={t("dataModels.list.owner")}>{model.owner.display_name}</Row>}
      </Stack>
      {physical && !observed && (
        <Stack spacing={1.5}>
          <Typography variant="overline">{t("dataModels.overview.platform")}</Typography>
          {error && <Alert severity="error">{error}</Alert>}
          <CommitField outlined optional label={t("dataModels.design.engine")} value={model.database_engine ?? ""} disabled={!canEdit}
            onCommit={(v) => save({ database_engine: v || null })} />
          <CommitField outlined optional code label={t("dataModels.design.database")} value={model.database_name ?? ""} disabled={!canEdit}
            onCommit={(v) => save({ database_name: v || null })} />
        </Stack>
      )}
      <Typography variant="body2" color="text.secondary">{hint}</Typography>
      {children}
    </Stack>
  );
}
