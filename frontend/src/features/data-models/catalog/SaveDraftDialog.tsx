/**
 * Explore catalog → Save as physical draft.
 *
 * Opening the dialog asks the server for a preview (nothing is written): what
 * the draft would hold, what the catalog left unknown and what would block.
 * Saving sends the previewed content hash; the server reads the catalog again
 * and answers 409 PREVIEW_STALE when it changed, so the person always saves
 * what they reviewed. One idempotency key per dialog: a retry after a network
 * failure returns the model the first attempt created instead of a second one.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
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
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { api, ApiError } from "@/api/client";
import type { DmReverseApplied, DmReversePreview, DmReverseSource } from "@/types";

export interface SaveDraftDialogProps {
  open: boolean;
  onClose: () => void;
  source: DmReverseSource;
  defaultName: string;
  /** The explorer's current positions, keyed by catalog table id. */
  layout: () => Record<string, { x: number; y: number }>;
}

/** The counts shown in the preview, in this order; a zero is left out. */
const COUNT_KEYS = [
  "tables",
  "boundary",
  "columns",
  "primary_keys",
  "alternate_keys",
  "relationships",
] as const;
const OPEN_KEYS = [
  "nullability_unknown",
  "optionality_unknown",
  "key_order_unverified",
  "types_unmapped",
  "relationships_without_key",
] as const;

function errorOf(err: unknown): { status?: number; code?: string; message?: string } {
  if (err instanceof ApiError) {
    const d = (err.detail && typeof err.detail === "object" ? err.detail : {}) as {
      code?: string;
      message?: string;
    };
    return { status: err.status, code: d.code, message: d.message };
  }
  return { message: err instanceof Error ? err.message : undefined };
}

export default function SaveDraftDialog({ open, onClose, source, defaultName, layout }: SaveDraftDialogProps) {
  const { t } = useTranslation("diagrams");
  const navigate = useNavigate();
  const [preview, setPreview] = useState<DmReversePreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [name, setName] = useState(defaultName);
  const [description, setDescription] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const key = useRef("");
  const generation = useRef(0);

  const cancelPending = useCallback(() => {
    generation.current += 1;
  }, []);

  const load = useCallback(async () => {
    const mine = ++generation.current;
    setLoading(true);
    setError(null);
    try {
      const out = await api.post<DmReversePreview>("/data-models/reverse-engineering/preview", source);
      if (mine === generation.current) setPreview(out);
    } catch (err) {
      if (mine !== generation.current) return;
      const e = errorOf(err);
      setPreview(null);
      setError(
        e.status === 403
          ? t("dataModels.reverse.noPermission")
          : (e.message ?? t("dataModels.reverse.previewFailed")),
      );
    } finally {
      if (mine === generation.current) setLoading(false);
    }
  }, [source, t]);

  useEffect(() => {
    if (!open) return;
    key.current = crypto.randomUUID();
    setName(defaultName);
    setDescription("");
    setConfirmed(false);
    setStale(false);
    setPreview(null);
    void load();
    // Closing drops any preview still in flight.
    return cancelPending;
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    if (!preview) return;
    setSaving(true);
    setError(null);
    try {
      const out = await api.post<DmReverseApplied>("/data-models/reverse-engineering/apply", {
        ...source,
        content_hash: preview.content_hash,
        name: name.trim(),
        description: description.trim() || null,
        idempotency_key: key.current,
        layout: layout(),
      });
      onClose();
      navigate(`/data-models/${out.id}`);
    } catch (err) {
      const e = errorOf(err);
      if (e.code === "PREVIEW_STALE") {
        // Nothing was saved: show what the catalog holds now and ask again.
        setStale(true);
        setConfirmed(false);
        void load();
      } else {
        setError(e.message ?? t("dataModels.reverse.saveFailed"));
      }
    } finally {
      setSaving(false);
    }
  };

  const blocked = (preview?.blocking.length ?? 0) > 0;
  const canSave = !!preview && !blocked && confirmed && name.trim().length > 0 && !saving && !loading;

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{t("dataModels.reverse.title")}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <Typography variant="body2" color="text.secondary">
            {t("dataModels.reverse.intro")}
          </Typography>
          {loading && <LinearProgress data-testid="reverse-loading" />}
          {stale && <Alert severity="warning">{t("dataModels.reverse.stale")}</Alert>}
          {error && (
            <Alert severity="error" data-testid="reverse-error">
              {error}
            </Alert>
          )}
          {preview && (
            <>
              <Box data-testid="reverse-counts">
                <Typography variant="subtitle2" gutterBottom>
                  {t("dataModels.reverse.willCreate")}
                </Typography>
                {COUNT_KEYS.filter((k) => preview.counts[k] > 0).map((k) => (
                  <Typography key={k} variant="body2" data-count={k}>
                    {t(`dataModels.reverse.count.${k}`, { count: preview.counts[k] })}
                  </Typography>
                ))}
              </Box>
              {OPEN_KEYS.some((k) => preview.counts[k] > 0) && (
                <Box data-testid="reverse-open">
                  <Typography variant="subtitle2" gutterBottom>
                    {t("dataModels.reverse.stillOpen")}
                  </Typography>
                  {OPEN_KEYS.filter((k) => preview.counts[k] > 0).map((k) => (
                    <Typography key={k} variant="body2" data-open={k}>
                      {t(`dataModels.reverse.open.${k}`, { count: preview.counts[k] })}
                    </Typography>
                  ))}
                </Box>
              )}
              {blocked && (
                <Alert severity="error" data-testid="reverse-blocking">
                  {t("dataModels.reverse.blocked")}
                  <Box component="ul" sx={{ m: 0, pl: 2 }}>
                    {preview.blocking.map((f, i) => (
                      <li key={`${f.code}-${i}`} dir="auto">
                        {f.message}
                      </li>
                    ))}
                  </Box>
                </Alert>
              )}
              {preview.unsupported.length > 0 && (
                <Typography variant="caption" color="text.secondary">
                  {t("dataModels.reverse.unsupported")}
                </Typography>
              )}
              <TextField
                label={t("dataModels.reverse.name")}
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                fullWidth
                inputProps={{ maxLength: 300 }}
              />
              <TextField
                label={t("dataModels.reverse.description")}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                fullWidth
                multiline
                minRows={2}
              />
              <FormControlLabel
                control={<Checkbox checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />}
                label={<Typography variant="body2">{t("dataModels.reverse.confirm")}</Typography>}
              />
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving}>
          {t("common:actions.cancel")}
        </Button>
        {error && !preview && (
          <Button onClick={() => void load()} disabled={loading}>
            {t("dataModels.reverse.retry")}
          </Button>
        )}
        <Button variant="contained" onClick={() => void save()} disabled={!canSave} data-testid="reverse-save">
          {t("dataModels.reverse.save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
