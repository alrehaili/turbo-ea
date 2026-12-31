/**
 * Matches the server found because two elements name the same inventory card.
 * Each is a proposal with its reason; nothing is linked until it is confirmed.
 * In the inspector it shows one element's matches, in its dialog the model's.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import LinearProgress from "@mui/material/LinearProgress";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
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

/** One element's matches, each linked by its own button. */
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
  if (!suggestions.length) return null;
  return (
    <Alert severity="info" data-testid="dm-entity-suggestions" sx={{ "& .MuiAlert-message": { flex: 1, minWidth: 0 } }}>
      <Typography variant="subtitle2">{t("dataModels.suggestions.forEntity")}</Typography>
      <Stack component="ul" spacing={0.5} sx={{ listStyle: "none", m: 0, p: 0 }}>
        {suggestions.map((s) => (
          <Stack key={keyOf(s)} component="li" direction="row" spacing={1} alignItems="center">
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>
                <bdi>{s.to_entity_name}</bdi> · <bdi>{s.to_model.name}</bdi>
              </Typography>
              <Reason suggestion={s} />
            </Box>
            <Button
              size="small"
              disabled={disabled}
              aria-label={t("dataModels.suggestions.linkTo", { name: s.to_entity_name })}
              onClick={() => void onRun([linkOp(s)])}
            >
              {t("dataModels.link")}
            </Button>
          </Stack>
        ))}
      </Stack>
    </Alert>
  );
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
        <Stack component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
          {all.map((s) => {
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
                    </Box>
                  }
                />
              </Box>
            );
          })}
        </Stack>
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
