/**
 * Activate or deactivate a building block of the shipped metamodel.
 *
 * One question and one button. When something stands in the way the dialog says
 * what, in plain words, and offers no button: the API refuses it too
 * (`services/type_activation.py`).
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Typography from "@mui/material/Typography";
import { api, ApiError } from "@/api/client";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useTypeLabel } from "@/hooks/useResolveLabel";
import type { CardType } from "@/types";
import { metamodelErrorMessage } from "./metamodelLock";

export interface ActivationBlocker {
  reason:
    | "cards"
    | "required_by"
    | "needs"
    | "module"
    | "extension"
    | "survey"
    | "portal"
    | "collection"
    | "servicenow";
  count: number;
  items: { key: string; label: string }[];
  /** For `cards`: how many of them are archived. */
  archived?: number;
}

export interface TypeActivationDialogProps {
  /** The building block to switch over; `null` closes the dialog. */
  cardType: CardType | null;
  types: CardType[];
  onClose: () => void;
  onChanged: () => void;
}

function blockersOf(err: unknown): ActivationBlocker[] | null {
  const detail = err instanceof ApiError ? (err.detail as { blockers?: ActivationBlocker[] } | null) : null;
  return Array.isArray(detail?.blockers) ? detail.blockers : null;
}

export default function TypeActivationDialog({ cardType, types, onClose, onChanged }: TypeActivationDialogProps) {
  const { t } = useTranslation(["admin", "common"]);
  const typeLabel = useTypeLabel();
  const key = cardType?.key ?? null;
  const { data, error } = useApiQuery<{ active: boolean; blockers: ActivationBlocker[] }>(
    key ? `/metamodel/types/${key}/activation` : null,
  );
  const [refused, setRefused] = useState<ActivationBlocker[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setRefused(null);
    setFailure(null);
    setSaving(false);
  }, [key]);

  if (!cardType) return null;
  const verb = cardType.is_hidden ? "activate" : "deactivate";
  const blockers = refused ?? data?.blockers ?? null;
  const nameOf = (item: ActivationBlocker["items"][number]) => {
    const type = types.find((x) => x.key === item.key);
    return type ? typeLabel(type) : item.label;
  };

  const confirm = async () => {
    setSaving(true);
    setFailure(null);
    try {
      await api.patch(`/metamodel/types/${cardType.key}`, { is_hidden: !cardType.is_hidden });
      onChanged();
      onClose();
    } catch (err) {
      const found = blockersOf(err);
      if (found) setRefused(found);
      else setFailure(metamodelErrorMessage(err, t, t("metamodel.activation.failed")));
      setSaving(false);
    }
  };

  return (
    <Dialog open onClose={saving ? undefined : onClose} maxWidth="sm" fullWidth disableRestoreFocus>
      <DialogTitle>{t(`metamodel.activation.${verb}Title`, { label: typeLabel(cardType) })}</DialogTitle>
      <DialogContent>
        {failure && <Alert severity="error" sx={{ mb: 2 }}>{failure}</Alert>}
        {error && !blockers && <Alert severity="error">{t("metamodel.activation.loadFailed")}</Alert>}
        {!blockers && !error && (
          <Box sx={{ display: "flex", justifyContent: "center", py: 2 }}>
            <CircularProgress size={24} />
          </Box>
        )}
        {blockers?.length === 0 && <Typography variant="body2">{t(`metamodel.activation.${verb}Text`)}</Typography>}
        {!!blockers?.length && (
          <>
            <Alert severity="info" sx={{ mb: 2 }}>{t(`metamodel.activation.${verb}Blocked`)}</Alert>
            <Box component="ul" sx={{ m: 0, paddingInlineStart: 2.5 }}>
              {blockers.map((b) => (
                <Box component="li" key={b.reason} sx={{ mb: 1.5 }}>
                  <Typography variant="body2">
                    {t(`metamodel.activation.reason.${b.reason}`, { count: b.count })}
                    {!!b.archived && ` ${t("metamodel.activation.archived", { count: b.archived })}`}
                  </Typography>
                  {b.items.length > 0 && (
                    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mt: 0.5 }}>
                      {b.items.map((item) => (
                        <Chip key={item.key} size="small" variant="outlined" label={<bdi>{nameOf(item)}</bdi>} />
                      ))}
                    </Box>
                  )}
                </Box>
              ))}
            </Box>
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving}>
          {t(blockers?.length ? "common:actions.close" : "common:actions.cancel")}
        </Button>
        {blockers?.length === 0 && (
          <Button variant="contained" onClick={confirm} disabled={saving}>
            {t(`metamodel.activation.${verb}`)}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
