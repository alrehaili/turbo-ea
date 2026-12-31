/**
 * The GovOrg metamodel release of this workspace: what is installed, what
 * differs from the shipped definition, and what the workspace added itself.
 * A new release is applied only from here, after its changes were shown.
 */
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemText from "@mui/material/ListItemText";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import { api } from "@/api/client";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useDateFormat } from "@/hooks/useDateFormat";
import { useResolveLabel, useTypeLabel } from "@/hooks/useResolveLabel";
import type { CardType, MetamodelReleaseStatus } from "@/types";

/** Changes listed one by one; a first installation has hundreds. */
const SHOWN = 100;

export default function MetamodelReleasePanel({
  onApplied,
  types,
}: {
  onApplied: () => void;
  /** Names the card types of a relationship. */
  types: CardType[];
}) {
  const { t } = useTranslation(["admin", "common"]);
  const { formatDate } = useDateFormat();
  const { data, error, refetch } = useApiQuery<MetamodelReleaseStatus>("/metamodel/release");
  const [open, setOpen] = useState(false);
  const typeLabel = useTypeLabel();
  const resolve = useResolveLabel();
  const typeName = (key: string) => typeLabel(types.find((x) => x.key === key)) || key;
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const apply = useCallback(async () => {
    if (!data) return;
    setSaving(true);
    setSaveError(null);
    try {
      await api.post("/metamodel/release/apply", { version: data.shipped });
      refetch();
      onApplied();
      setOpen(false);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : t("common:errors.generic"));
    } finally {
      setSaving(false);
    }
  }, [data, onApplied, refetch, t]);

  if (error) {
    return (
      <Alert severity="error" sx={{ mb: 2 }}>
        {t("metamodel.release.loadFailed")}
      </Alert>
    );
  }
  if (!data) return null;

  const installed = data.history[0];
  const differs = data.pending || data.changes.length > 0;
  const state = data.pending ? "pending" : data.changes.length > 0 ? "drift" : "current";

  return (
    <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, flexWrap: "wrap" }}>
        <MaterialSymbol icon="lock" size={22} />
        <Typography variant="subtitle1" fontWeight={600}>
          {t("metamodel.release.title", { version: data.installed ?? "–" })}
        </Typography>
        <Chip
          size="small"
          color={differs ? "warning" : "success"}
          label={t(`metamodel.release.state.${state}`, { version: data.shipped })}
        />
        <Box sx={{ flex: 1 }} />
        <Button size="small" variant={differs ? "contained" : "text"} onClick={() => setOpen(true)}>
          {t(differs ? "metamodel.release.review" : "metamodel.release.details")}
        </Button>
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
        {t("metamodel.release.counts", {
          specification: data.specification,
          blocks: data.counts.blocks,
          attributes: data.counts.attributes,
          relationships: data.counts.relationships,
        })}
      </Typography>

      <Dialog open={open} onClose={() => setOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>{t("metamodel.release.dialogTitle", { version: data.shipped })}</DialogTitle>
        <DialogContent dividers>
          {saveError && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {saveError}
            </Alert>
          )}
          {data.conflicts.length > 0 && (
            <Alert severity="warning" sx={{ mb: 2 }}>
              {t("metamodel.release.conflicts")}
              <Box component="ul" sx={{ m: 0, paddingInlineStart: 2.5 }}>
                {data.conflicts.map((f) => (
                  <li key={`${f.type}.${f.key}`}>
                    <bdi>{`${f.type_label}: ${f.label} (${f.key})`}</bdi>
                  </li>
                ))}
              </Box>
            </Alert>
          )}
          <Typography variant="body2" sx={{ mb: 2 }}>
            {t("metamodel.release.rules")}
          </Typography>

          <Typography variant="subtitle2">
            {t("metamodel.release.changes", { count: data.changes.length })}
          </Typography>
          <List dense>
            {data.changes.slice(0, SHOWN).map((c) => (
              <ListItem key={`${c.kind}:${c.key}`} disableGutters>
                <ListItemText
                  primary={`${c.label} (${c.key})`}
                  secondary={
                    c.action === "create" ? t("metamodel.release.created") : c.parts.join("; ")
                  }
                />
              </ListItem>
            ))}
            {data.changes.length > SHOWN && (
              <ListItem disableGutters>
                <ListItemText
                  primary={t("metamodel.release.more", { count: data.changes.length - SHOWN })}
                />
              </ListItem>
            )}
          </List>

          <Typography variant="subtitle2">
            {t("metamodel.release.additions", {
              count: data.outside_definition.length + data.local_fields.length,
            })}
          </Typography>
          <List dense>
            {data.outside_definition.map((x) => (
              <ListItem key={`${x.kind}:${x.key}`} disableGutters>
                <ListItemText
                  primary={`${x.label} (${x.key})`}
                  secondary={[
                    t(`metamodel.release.reason.${x.reason}`),
                    ...(x.cards ? [t("metamodel.release.cards", { count: x.cards })] : []),
                  ].join(" · ")}
                />
              </ListItem>
            ))}
            {data.local_fields.map((f) => (
              <ListItem key={`${f.type}.${f.key}`} disableGutters>
                <ListItemText
                  primary={`${f.type_label}: ${f.label ?? f.key}`}
                  secondary={t("metamodel.release.localField")}
                />
              </ListItem>
            ))}
          </List>

          <Typography variant="subtitle2">
            {t("metamodel.release.native", { count: data.native_relationships.length })}
          </Typography>
          <List dense>
            {data.native_relationships.map((r) => (
              <ListItem key={r.ref} disableGutters>
                <ListItemText
                  primary={`${typeName(r.source_type_key)} ${resolve(r.label, r.translations?.label)} ${typeName(r.target_type_key)} (${r.ref})`}
                  secondary={t(`metamodel.release.heldIn.${r.held_in}`)}
                />
              </ListItem>
            ))}
          </List>

          {installed && (
            <Typography variant="caption" color="text.secondary">
              {t(`metamodel.release.applied.${installed.origin}`, {
                version: installed.version,
                date: formatDate(installed.applied_at),
                name: installed.applied_by ?? "–",
              })}
            </Typography>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>{t("common:actions.close")}</Button>
          {differs && (
            <Button variant="contained" onClick={apply} disabled={saving || data.conflicts.length > 0}>
              {t("metamodel.release.apply", { version: data.shipped })}
            </Button>
          )}
        </DialogActions>
      </Dialog>
    </Paper>
  );
}
