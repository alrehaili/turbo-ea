/**
 * Matches the server found because two elements name the same inventory card.
 * Each is a proposal with its reason; nothing is linked until it is confirmed.
 * An element with no link at that level is missing one and comes first; for an
 * element that has one, a match is another possible link, shown beside what is
 * recorded, because more than one can be right and none has to be.
 * In the inspector it shows one element's matches, in its dialog the model's.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import LinearProgress from "@mui/material/LinearProgress";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useApiQuery } from "@/hooks/useApiQuery";
import type { DmLinkSuggestion, DmOp } from "@/types";

export interface SuggestionList {
  suggestions: DmLinkSuggestion[];
  truncated: boolean;
}

const keyOf = (s: DmLinkSuggestion) => `${s.entity_id}:${s.to_model.id}:${s.to_entity_id}`;

const linkOp = (s: DmLinkSuggestion): DmOp => ({
  op: "link.create",
  entity_id: s.entity_id,
  to_model_id: s.to_model.id,
  to_entity_id: s.to_entity_id,
  kind: s.kind,
  to_revision_number: null,
});

function Reason({ suggestion: s }: { suggestion: DmLinkSuggestion }) {
  const { t } = useTranslation("diagrams");
  return (
    <Typography variant="caption" color="text.secondary" component="div">
      {t("dataModels.crossLinks.sharedCard", { names: s.cards.map((c) => c.name).join(t("dataModels.list.separator")) })}
    </Typography>
  );
}

/** What the element is linked to already, so a second link is a decision and not a surprise. */
function Existing({ suggestion: s }: { suggestion: DmLinkSuggestion }) {
  const { t } = useTranslation("diagrams");
  if (!s.existing.length) return null;
  return (
    <Typography variant="caption" color="text.secondary" component="div">
      {t("dataModels.suggestions.existing", {
        names: s.existing
          .map((x) => `${x.entity_name ?? t("dataModels.setup.missingEntity")} (${x.model.name})`)
          .join(t("dataModels.list.separator")),
      })}
    </Typography>
  );
}

/** Missing links first, then the additional ones; empty groups are left out. */
function grouped(all: DmLinkSuggestion[]) {
  return (["missing", "additional"] as const)
    .map((group) => ({ group, items: all.filter((s) => s.additional === (group === "additional")) }))
    .filter((g) => g.items.length > 0);
}

/** One element's matches; each asks once more before it is linked. */
export function EntitySuggestions({
  suggestions,
  disabled,
  onRun,
}: {
  suggestions: DmLinkSuggestion[];
  disabled: boolean;
  onRun: (ops: DmOp[]) => Promise<boolean> | void;
}) {
  const { t } = useTranslation("diagrams");
  const [asking, setAsking] = useState<string | null>(null);
  const confirm = (s: DmLinkSuggestion) => {
    setAsking(null);
    void onRun([linkOp(s)]);
  };
  return grouped(suggestions).map(({ group, items }) => (
    <Alert
      key={group}
      severity="info"
      variant={group === "missing" ? "standard" : "outlined"}
      icon={<MaterialSymbol icon={group === "missing" ? "link_off" : "add_link"} size={20} />}
      data-testid={`dm-entity-suggestions-${group}`}
      sx={{ "& .MuiAlert-message": { flex: 1, minWidth: 0 } }}
    >
      <Typography variant="subtitle2">{t(`dataModels.suggestions.${group}`)}</Typography>
      {group === "additional" && <Existing suggestion={items[0]} />}
      <Stack component="ul" spacing={0.5} sx={{ listStyle: "none", m: 0, p: 0 }}>
        {items.map((s) => (
          <Stack key={keyOf(s)} component="li" direction="row" spacing={1} alignItems="center">
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>
                <bdi>{s.to_entity_name}</bdi> · <bdi>{s.to_model.name}</bdi>
              </Typography>
              <Reason suggestion={s} />
              {asking === keyOf(s) && (
                <Box role="group" aria-label={t("dataModels.suggestions.confirm", { from: s.entity_name, to: s.to_entity_name })}>
                  <Typography variant="body2" sx={{ mt: 0.5 }}>
                    {t("dataModels.suggestions.confirm", { from: s.entity_name, to: s.to_entity_name })}
                  </Typography>
                  <Button size="small" variant="contained" autoFocus disabled={disabled} onClick={() => confirm(s)}>
                    {t(group === "missing" ? "dataModels.suggestions.confirmLink" : "dataModels.suggestions.confirmAnother")}
                  </Button>
                  <Button size="small" onClick={() => setAsking(null)}>{t("dataModels.cancel")}</Button>
                </Box>
              )}
            </Box>
            {asking !== keyOf(s) && (
              <Button
                size="small"
                disabled={disabled}
                aria-label={t("dataModels.suggestions.linkTo", { name: s.to_entity_name })}
                onClick={() => setAsking(keyOf(s))}
              >
                {t("dataModels.link")}
              </Button>
            )}
          </Stack>
        ))}
      </Stack>
    </Alert>
  ));
}

/** Every match of the model: tick the right ones, then link them in one step. */
export default function LinkSuggestionsDialog({
  modelId,
  readOnly,
  onRun,
  onClose,
}: {
  modelId: string;
  readOnly: boolean;
  onRun: (ops: DmOp[]) => Promise<boolean>;
  onClose: () => void;
}) {
  const { t } = useTranslation("diagrams");
  const { data, loading, error } = useApiQuery<SuggestionList>(`/data-models/${modelId}/link-suggestions`);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const all = data?.suggestions ?? [];
  const chosen = all.filter((s) => picked.has(keyOf(s)));
  const toggle = (key: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const apply = async () => {
    setSaving(true);
    const ok = await onRun(chosen.map(linkOp));
    setSaving(false);
    if (ok) onClose();
  };
  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{t("dataModels.suggestions.title")}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          {t("dataModels.suggestions.help")}
        </Typography>
        {loading && <LinearProgress />}
        {error && <Alert severity="error">{error.message}</Alert>}
        {data && !all.length && <Alert severity="success">{t("dataModels.suggestions.none")}</Alert>}
        {grouped(all).map(({ group, items }) => (
        <Box key={group} component="section" aria-label={t(`dataModels.suggestions.${group}`)} sx={{ mb: 2 }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <MaterialSymbol icon={group === "missing" ? "link_off" : "add_link"} size={18} />
          <Typography variant="subtitle2" component="h3">{t(`dataModels.suggestions.${group}`)}</Typography>
          <Chip size="small" color={group === "missing" ? "warning" : "default"} variant="outlined" label={items.length} />
        </Stack>
        <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 0.5 }}>{t(`dataModels.suggestions.${group}Help`)}</Typography>
        <Stack component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
          {items.map((s) => {
            const key = keyOf(s);
            return (
              <Box component="li" key={key} sx={{ borderTop: 1, borderColor: "divider", py: 0.75 }}>
                <FormControlLabel
                  sx={{ alignItems: "flex-start", m: 0 }}
                  control={<Checkbox size="small" checked={picked.has(key)} disabled={readOnly || saving} onChange={() => toggle(key)} />}
                  label={
                    <Box sx={{ pt: 0.5 }}>
                      <Typography variant="body2">
                        <bdi>{s.entity_name}</bdi> · {t(`dataModels.setup.${s.kind}`)} · <bdi>{s.to_entity_name}</bdi>
                      </Typography>
                      <Typography variant="caption" color="text.secondary" component="div">
                        <bdi>{s.to_model.name}</bdi> · {t(`dataModels.kind.${s.to_model.kind}`)}
                      </Typography>
                      <Reason suggestion={s} />
                      <Existing suggestion={s} />
                    </Box>
                  }
                />
              </Box>
            );
          })}
        </Stack>
        </Box>
        ))}
        {data?.truncated && <Typography variant="caption">{t("dataModels.suggestions.truncated")}</Typography>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("dataModels.close")}</Button>
        <Button variant="contained" disabled={readOnly || saving || !chosen.length} onClick={() => void apply()}>
          {t("dataModels.suggestions.apply", { count: chosen.length })}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
