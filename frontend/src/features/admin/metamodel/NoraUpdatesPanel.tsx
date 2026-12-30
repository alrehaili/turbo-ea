/**
 * The updates offered to a workspace on the NORA metamodel: a better card layout,
 * a correction of the infrastructure weights, and clearer section names. Nothing changes the metamodel
 * of such a workspace by itself, so each is previewed here and applied by an
 * administrator. An applied update disappears, and the panel with the last one.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import { api } from "@/api/client";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useApiQuery } from "@/hooks/useApiQuery";
import type { NoraUpdate, NoraUpdateType } from "@/types";

const ICONS: Record<NoraUpdate["update"], string> = {
  layout: "view_agenda",
  weights: "balance",
  names: "label",
};

export default function NoraUpdatesPanel({ onApplied }: { onApplied: () => void }) {
  const { t } = useTranslation(["admin", "common"]);
  const { data, error, refetch } = useApiQuery<NoraUpdate[]>("/metamodel/nora-updates");
  const [shown, setShown] = useState<NoraUpdate["update"] | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  if (error) {
    return (
      <Alert severity="error" sx={{ mb: 2 }}>
        {t("metamodel.noraUpdates.loadFailed")}
      </Alert>
    );
  }
  const pending = (data ?? []).filter((u) => u.pending);
  const open = pending.find((u) => u.update === shown) ?? null;

  const apply = async (update: NoraUpdate) => {
    setSaving(true);
    setSaveError(null);
    try {
      await api.post(`/metamodel/nora-updates/${update.update}/apply`, { digest: update.digest });
      setShown(null);
      onApplied();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : t("common:errors.generic"));
    } finally {
      // Also after a refusal: the preview it refused is out of date.
      refetch();
      setSaving(false);
    }
  };

  return (
    <>
      {pending.map((u) => (
        <Paper key={u.update} variant="outlined" sx={{ p: 2, mb: 2 }}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, flexWrap: "wrap" }}>
            <MaterialSymbol icon={ICONS[u.update]} size={22} />
            <Typography variant="subtitle1" fontWeight={600}>
              {t(`metamodel.noraUpdates.${u.update}.title`)}
            </Typography>
            <Box sx={{ flex: 1 }} />
            <Button
              size="small"
              variant="contained"
              onClick={() => {
                setSaveError(null);
                setShown(u.update);
              }}
            >
              {t("metamodel.noraUpdates.review")}
            </Button>
          </Box>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {t(`metamodel.noraUpdates.${u.update}.summary`, { count: u.types.length })}
          </Typography>
        </Paper>
      ))}
      <Dialog open={!!open} onClose={() => setShown(null)} maxWidth="md" fullWidth>
        {open && (
          <>
            <DialogTitle>{t(`metamodel.noraUpdates.${open.update}.title`)}</DialogTitle>
            <DialogContent dividers>
              {saveError && (
                <Alert severity="error" sx={{ mb: 2 }}>
                  {saveError}
                </Alert>
              )}
              <Typography variant="body2" sx={{ mb: 2 }}>
                {t(`metamodel.noraUpdates.${open.update}.rules`)}
              </Typography>
              {open.types.length === 0 && (
                <Typography variant="body2">{t("metamodel.noraUpdates.nothing")}</Typography>
              )}
              {open.types.map((type) => (
                <TypePreview key={type.key} type={type} />
              ))}
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setShown(null)}>{t("common:actions.cancel")}</Button>
              <Button variant="contained" onClick={() => apply(open)} disabled={saving}>
                {t("metamodel.noraUpdates.apply")}
              </Button>
            </DialogActions>
          </>
        )}
      </Dialog>
    </>
  );
}

function TypePreview({ type }: { type: NoraUpdateType }) {
  const { t } = useTranslation("admin");
  const lines: [string, string][] = [];
  if (type.sections.length > 0) {
    lines.push([t("metamodel.noraUpdates.sections"), type.sections.join(" · ")]);
  }
  const renames = type.section_names.filter((n) => n.old !== n.new);
  if (renames.length > 0) {
    lines.push([
      t("metamodel.noraUpdates.sectionNames"),
      renames.map((n) => t("metamodel.noraUpdates.change", n)).join("; "),
    ]);
  }
  if (type.section_names.length > 0) {
    lines.push([
      t("metamodel.noraUpdates.sectionNamesArabic"),
      type.section_names
        .map((n) => t("metamodel.noraUpdates.changeArabic", { old: n.old_ar || "–", new: n.new_ar }))
        .join("; "),
    ]);
  }
  if (type.moved.length > 0) {
    lines.push([
      t("metamodel.noraUpdates.moved", { count: type.moved.length }),
      type.moved.map((m) => t("metamodel.noraUpdates.move", m)).join("; "),
    ]);
  }
  if (type.renamed.length > 0) {
    lines.push([
      t("metamodel.noraUpdates.renamed"),
      type.renamed.map((r) => t("metamodel.noraUpdates.change", r)).join("; "),
    ]);
  }
  if (type.hidden_fields.length > 0) {
    lines.push([t("metamodel.noraUpdates.hidden"), type.hidden_fields.join("; ")]);
  }
  if (type.weights.length > 0) {
    lines.push([
      t("metamodel.noraUpdates.weights"),
      type.weights
        .map((w) => `${w.field}: ${t("metamodel.noraUpdates.change", w)}`)
        .join("; "),
    ]);
  }
  if (type.scores) {
    lines.push([
      t("metamodel.noraUpdates.scores"),
      type.scores.cards > 0
        ? t("metamodel.noraUpdates.scoreChange", { ...type.scores, count: type.scores.cards })
        : t("metamodel.noraUpdates.noCards"),
    ]);
  }
  return (
    <Box sx={{ py: 1.5, borderTop: 1, borderColor: "divider" }}>
      <Typography variant="subtitle2">
        {type.label}
        {type.is_hidden ? ` (${t("metamodel.hidden")})` : ""}
      </Typography>
      {lines.map(([name, text]) => (
        <Typography key={name} variant="body2" color="text.secondary">
          <Box component="span" sx={{ color: "text.primary" }}>
            {name}:
          </Box>{" "}
          {text}
        </Typography>
      ))}
      {type.local_fields.length > 0 && (
        <Alert severity="info" sx={{ mt: 1 }}>
          {t("metamodel.noraUpdates.local", { fields: type.local_fields.join(", ") })}
        </Alert>
      )}
      {type.kept_sections.length > 0 && (
        <Alert severity="info" sx={{ mt: 1 }}>
          {t("metamodel.noraUpdates.keptSections", { sections: type.kept_sections.join(", ") })}
        </Alert>
      )}
      {type.kept_visible.length > 0 && (
        <Alert severity="info" sx={{ mt: 1 }}>
          {t("metamodel.noraUpdates.kept", { fields: type.kept_visible.join(", ") })}
        </Alert>
      )}
    </Box>
  );
}
