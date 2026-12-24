/**
 * What the Data Model Designer says about a card. A Data Model card shows its
 * one designer model (type, state, revision, source) and opens it, or offers
 * to create or link one. The cards a model describes list those models. All of
 * it is read from the designer; nothing is kept on the card.
 */
import { useState } from "react";
import { Link as RouterLink, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import Accordion from "@mui/material/Accordion";
import AccordionDetails from "@mui/material/AccordionDetails";
import AccordionSummary from "@mui/material/AccordionSummary";
import Alert from "@mui/material/Alert";
import Autocomplete from "@mui/material/Autocomplete";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import LinearProgress from "@mui/material/LinearProgress";
import Link from "@mui/material/Link";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { api } from "@/api/client";
import ModelStateChip from "@/features/data-models/ModelStateChip";
import ModelTraceDialog from "@/features/data-models/ModelTraceDialog";
import { modelLinkVerb } from "@/features/data-models/modelCard";
import { MODEL_KIND_ICON, MODEL_KINDS } from "@/features/data-models/modelKind";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useDateFormat } from "@/hooks/useDateFormat";
import type { Card, DmForCard, DmModelSummary } from "@/types";

const STATES = ["none", "current", "target", "transition"] as const;

export default function DataModelSection({ card, onChanged }: { card: Card; onChanged?: () => void }) {
  const { t } = useTranslation("diagrams");
  const navigate = useNavigate();
  const { formatDate } = useDateFormat();
  const [key, setKey] = useState(0);
  const { data, loading, error } = useApiQuery<DmForCard>(`/data-models/for-card/${card.id}`, { refetchKey: key });
  const [dialog, setDialog] = useState<"create" | "link" | "trace" | null>(null);
  const [kind, setKind] = useState<DmModelSummary["kind"]>("logical");
  const [state, setState] = useState<(typeof STATES)[number]>("none");
  const [picked, setPicked] = useState<DmModelSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const models = useApiQuery<DmModelSummary[]>(dialog === "link" ? "/data-models" : null);

  // Only a Data Model card always has something to say here.
  if (error || (!data && !loading) || (data && !data.is_model_card && data.relationships.length === 0)) return null;
  if (!data) return card.type === "DataModel" ? <LinearProgress /> : null;

  const close = () => {
    setDialog(null);
    setFailure(null);
    setPicked(null);
  };
  const run = async (request: () => Promise<unknown>) => {
    setBusy(true);
    setFailure(null);
    try {
      await request();
      close();
      setKey((k) => k + 1);
      onChanged?.();
    } catch (err) {
      setFailure(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };
  const create = () =>
    run(async () => {
      const m = await api.post<DmModelSummary>("/data-models", {
        name: card.name,
        kind,
        architecture_state: state,
        card_id: card.id,
      });
      navigate(`/data-models/${m.id}`);
    });

  const { model, provenance, relationships } = data;
  return (
    <Accordion defaultExpanded disableGutters>
      <AccordionSummary expandIcon={<MaterialSymbol icon="expand_more" size={20} />}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <MaterialSymbol icon="schema" size={20} />
          <Typography sx={{ fontWeight: 600 }}>{t("dataModels.cardLink.section")}</Typography>
        </Box>
      </AccordionSummary>
      <AccordionDetails>
        <Stack spacing={2}>
          {data.restricted && <Alert severity="info">{t("dataModels.cardLink.restricted")}</Alert>}
          {data.is_model_card && !data.restricted && !model && (
            <Typography variant="body2" color="text.secondary">{t("dataModels.cardLink.notLinked")}</Typography>
          )}
          {model && (
            <>
              <Stack direction="row" useFlexGap sx={{ gap: 1, flexWrap: "wrap", alignItems: "center" }}>
                <Chip
                  size="small"
                  icon={<MaterialSymbol icon={MODEL_KIND_ICON[model.kind]} size={16} />}
                  label={t(`dataModels.kind.${model.kind}`)}
                />
                <ModelStateChip model={model} />
                {model.published_revision ? (
                  <Link component={RouterLink} to={`/data-models/${model.id}/revisions/${model.published_revision}`} variant="body2">
                    {t("dataModels.release.published", { n: model.published_revision })}
                  </Link>
                ) : (
                  <Typography variant="body2" color="text.secondary">{t("dataModels.release.unpublished")}</Typography>
                )}
              </Stack>
              {provenance && (
                <Typography variant="body2" color="text.secondary">
                  {t("dataModels.cardLink.readFrom", {
                    connection: provenance.connection,
                    date: formatDate(provenance.fetched_at),
                  })}
                </Typography>
              )}
              <Stack direction="row" useFlexGap sx={{ gap: 1, flexWrap: "wrap" }}>
                <Button
                  size="small"
                  variant="contained"
                  component={RouterLink}
                  to={`/data-models/${model.id}`}
                  startIcon={<MaterialSymbol icon="schema" size={18} />}
                >
                  {t("dataModels.cardLink.openDesigner")}
                </Button>
                <Button size="small" variant="outlined" startIcon={<MaterialSymbol icon="route" size={18} />} onClick={() => setDialog("trace")}>
                  {t("dataModels.cardLink.trace.open")}
                </Button>
              </Stack>
            </>
          )}
          {!model && data.can_link && !data.restricted && (
            <Stack direction="row" useFlexGap sx={{ gap: 1, flexWrap: "wrap" }}>
              <Button size="small" variant="contained" startIcon={<MaterialSymbol icon="add" size={18} />} onClick={() => setDialog("create")}>
                {t("dataModels.cardLink.createModel")}
              </Button>
              <Button size="small" variant="outlined" startIcon={<MaterialSymbol icon="add_link" size={18} />} onClick={() => setDialog("link")}>
                {t("dataModels.cardLink.linkModel")}
              </Button>
            </Stack>
          )}
          {relationships.length > 0 && (
            <Box>
              <Typography variant="caption" color="text.secondary">{t("dataModels.cardLink.relationshipsHelp")}</Typography>
              <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
                {relationships.map((r) => (
                  <Box component="li" key={`${r.type}:${r.outgoing}:${r.card.id}`} sx={{ py: 0.5 }}>
                    <Typography variant="body2" component="span" color="text.secondary">
                      {modelLinkVerb(r.type, r.outgoing, t as (k: string) => string) ?? r.type}{" "}
                    </Typography>
                    <Link component={RouterLink} to={`/cards/${r.card.id}`} variant="body2" dir="auto">{r.card.name}</Link>
                    <Typography variant="caption" color="text.secondary"> · {t("dataModels.cardLink.entities", { n: r.count })}</Typography>
                  </Box>
                ))}
              </Box>
            </Box>
          )}
        </Stack>
      </AccordionDetails>

      {dialog === "trace" && model && <ModelTraceDialog modelId={model.id} onClose={close} />}
      <Dialog open={dialog === "create" || dialog === "link"} onClose={close} maxWidth="xs" fullWidth>
        <DialogTitle>{t(dialog === "link" ? "dataModels.cardLink.linkModel" : "dataModels.cardLink.createModel")}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {failure && <Alert severity="error">{failure}</Alert>}
            {dialog === "link" ? (
              <Autocomplete
                options={(models.data ?? []).filter((m) => !m.card && m.my_access !== "view")}
                loading={models.loading}
                value={picked}
                onChange={(_, v) => setPicked(v)}
                getOptionLabel={(m) => m.name}
                getOptionKey={(m) => m.id}
                isOptionEqualToValue={(a, b) => a.id === b.id}
                renderInput={(p) => (
                  <TextField {...p} label={t("dataModels.crossLinks.targetModel")} helperText={t("dataModels.cardLink.linkModelHelp")} />
                )}
              />
            ) : (
              <>
                <TextField select label={t("dataModels.kindLabel")} value={kind} onChange={(e) => setKind(e.target.value as DmModelSummary["kind"])}>
                  {MODEL_KINDS.map((k) => <MenuItem key={k} value={k}>{t(`dataModels.kind.${k}`)}</MenuItem>)}
                </TextField>
                <TextField select label={t("dataModels.setup.architectureState")} value={state} onChange={(e) => setState(e.target.value as typeof state)}>
                  {STATES.map((s) => <MenuItem key={s} value={s}>{t(`dataModels.setup.states.${s}`)}</MenuItem>)}
                </TextField>
              </>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={close}>{t("dataModels.cancel")}</Button>
          <Button
            variant="contained"
            disabled={busy || (dialog === "link" && !picked)}
            onClick={() =>
              void (dialog === "link"
                ? run(() => api.put(`/data-models/${picked?.id}/card`, { card_id: card.id }))
                : create())
            }
          >
            {t(dialog === "link" ? "dataModels.cardLink.link" : "dataModels.create")}
          </Button>
        </DialogActions>
      </Dialog>
    </Accordion>
  );
}
