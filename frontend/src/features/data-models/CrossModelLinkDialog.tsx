import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import LinearProgress from "@mui/material/LinearProgress";
import ListItemText from "@mui/material/ListItemText";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useApiQuery } from "@/hooks/useApiQuery";
import type { DmContent, DmModelDetail, DmModelSummary, DmOp, DmPublishedRevision } from "@/types";
import { rankLinkCandidates, type LinkSpec } from "./crossModelLinks";

interface Props {
  open: boolean;
  /** The model the source entity belongs to (logical or physical). */
  content: DmContent;
  entityId: string;
  spec: LinkSpec;
  onClose: () => void;
  onApply: (ops: DmOp[]) => void;
}

/**
 * Author one cross-model link: a logical entity refines a conceptual one, a
 * physical entity implements a logical one, or a concept directly where there
 * is no logical model (assessment F04, GD-28). Only models the
 * reader may view are listed (`GET /data-models`); the server checks the level,
 * the visibility and the target entity again. Entities that trace to the same
 * inventory card are listed first as a hint — nothing is linked automatically.
 */
export default function CrossModelLinkDialog({ open, content, entityId, spec, onClose, onApply }: Props) {
  const { t } = useTranslation("diagrams");
  const [modelId, setModelId] = useState("");
  const [pin, setPin] = useState<string>("draft");
  const [targetId, setTargetId] = useState("");

  const models = useApiQuery<DmModelSummary[]>(open ? "/data-models" : null);
  const targets = useMemo(
    () =>
      spec.targetKinds.flatMap((kind) =>
        (models.data ?? []).filter((m) => m.kind === kind && m.status !== "archived"),
      ),
    [models.data, spec.targetKinds],
  );
  const detail = useApiQuery<DmModelDetail>(open && modelId ? `/data-models/${modelId}` : null, {
    keepPreviousData: false,
  });
  const draft = useApiQuery<DmContent>(open && modelId && pin === "draft" ? `/data-models/${modelId}/content` : null, {
    keepPreviousData: false,
  });
  const pinned = useApiQuery<DmPublishedRevision>(
    open && modelId && pin !== "draft" ? `/data-models/${modelId}/revisions/${pin}` : null,
    { keepPreviousData: false },
  );
  const targetContent = pin === "draft" ? draft.data : pinned.data?.semantic;
  const loadingTarget = pin === "draft" ? draft.loading : pinned.loading;
  const targetError = (pin === "draft" ? draft.error : pinned.error) ?? detail.error;
  const candidates = useMemo(
    () => (targetContent ? rankLinkCandidates(content, entityId, targetContent, modelId) : []),
    [content, entityId, targetContent, modelId],
  );
  const cardName = useMemo(() => {
    const names = new Map<string, string>();
    for (const tr of content.traces ?? []) if (tr.card?.name) names.set(tr.card_id, tr.card.name);
    return (id: string) => names.get(id) ?? id;
  }, [content.traces]);

  const reset = () => {
    setModelId("");
    setPin("draft");
    setTargetId("");
  };
  const close = () => {
    reset();
    onClose();
  };
  const apply = () => {
    if (!modelId || !targetId) return;
    onApply([
      {
        op: "link.create",
        entity_id: entityId,
        to_model_id: modelId,
        to_entity_id: targetId,
        kind: spec.kind,
        to_revision_number: pin === "draft" ? null : Number(pin),
      },
    ]);
    reset();
  };

  const title = t(`dataModels.crossLinks.title.${spec.kind}`);
  return (
    <Dialog open={open} onClose={close} maxWidth="sm" fullWidth disableRestoreFocus>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <Typography variant="body2" color="text.secondary">
            {t(`dataModels.crossLinks.help.${spec.kind}`)}
          </Typography>
          {models.loading && <LinearProgress aria-label={t("dataModels.crossLinks.loading")} />}
          {models.error && <Alert severity="error">{models.error.message}</Alert>}
          {models.data && targets.length === 0 && (
            <Alert severity="info">{t(`dataModels.crossLinks.noModels.${spec.kind}`)}</Alert>
          )}
          {targets.length > 0 && (
            <TextField
              select
              label={t("dataModels.crossLinks.targetModel")}
              value={modelId}
              onChange={(e) => {
                setModelId(e.target.value);
                setPin("draft");
                setTargetId("");
              }}
            >
              {targets.map((m) => (
                <MenuItem key={m.id} value={m.id}>
                  <bdi>{m.name}</bdi>
                  {spec.targetKinds.length > 1 && <>&nbsp;· {t(`dataModels.kind.${m.kind}`)}</>}
                </MenuItem>
              ))}
            </TextField>
          )}
          {spec.kind === "implements" && targets.find((m) => m.id === modelId)?.kind === "conceptual" && (
            <Alert severity="info">{t("dataModels.crossLinks.directHelp")}</Alert>
          )}
          {modelId && (
            <TextField
              select
              label={t("dataModels.crossLinks.pin")}
              value={pin}
              onChange={(e) => {
                setPin(e.target.value);
                setTargetId("");
              }}
              helperText={t("dataModels.crossLinks.pinHelp")}
            >
              <MenuItem value="draft">{t("dataModels.crossLinks.pinDraft")}</MenuItem>
              {(detail.data?.revisions ?? []).map((r) => (
                <MenuItem key={r.number} value={String(r.number)}>
                  {t("dataModels.crossLinks.pinRevision", { number: r.number })}
                </MenuItem>
              ))}
            </TextField>
          )}
          {modelId && loadingTarget && <LinearProgress aria-label={t("dataModels.crossLinks.loading")} />}
          {modelId && targetError && <Alert severity="error">{targetError.message}</Alert>}
          {modelId && targetContent && candidates.length === 0 && (
            <Alert severity="info">{t("dataModels.crossLinks.noCandidates")}</Alert>
          )}
          {modelId && candidates.length > 0 && (
            <TextField
              select
              label={t("dataModels.crossLinks.targetEntity")}
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
            >
              {candidates.map((c) => (
                <MenuItem key={c.entity.id} value={c.entity.id}>
                  <ListItemText
                    primary={<bdi>{c.entity.name}</bdi>}
                    secondary={
                      c.sharedCardIds.length > 0
                        ? t("dataModels.crossLinks.sharedCard", { names: c.sharedCardIds.map(cardName).join(", ") })
                        : undefined
                    }
                  />
                  {c.sharedCardIds.length > 0 && (
                    <Chip size="small" variant="outlined" label={t("dataModels.crossLinks.suggested")} sx={{ marginInlineStart: 1 }} />
                  )}
                </MenuItem>
              ))}
            </TextField>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={close}>{t("dataModels.cancel")}</Button>
        <Button variant="contained" disabled={!modelId || !targetId} onClick={apply}>
          {t("dataModels.link")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
