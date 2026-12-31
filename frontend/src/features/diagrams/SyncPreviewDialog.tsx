import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useRelationLabel, useTypeLabel } from "@/hooks/useResolveLabel";
import { runnableItems, syncItemKey, type SyncItem, type SyncItemKind } from "./syncPlan";

interface Props {
  /** The proposed changes; `null` keeps the dialog closed. */
  plan: SyncItem[] | null;
  syncing: boolean;
  onClose: () => void;
  onConfirm: (items: SyncItem[]) => void;
}

const SECTIONS: { kind: SyncItemKind; icon: string }[] = [
  { kind: "createCard", icon: "note_add" },
  { kind: "createRelation", icon: "add_link" },
  { kind: "changeParent", icon: "account_tree" },
  { kind: "deleteRelation", icon: "link_off" },
];

/**
 * The step between "sync" and the inventory: every change a sync would make,
 * by what it does, before any of them is sent. Rows that cannot be applied say
 * why and stay out of the confirmed set.
 */
export default function SyncPreviewDialog({ plan, syncing, onClose, onConfirm }: Props) {
  const { t } = useTranslation(["diagrams", "common"]);
  const { types, relationTypes } = useMetamodel();
  const typeLabel = useTypeLabel();
  const relLabel = useRelationLabel();
  const items = plan ?? [];
  const runnable = runnableItems(items);
  const blocked = items.length - runnable.length;
  const deletes = runnable.some((i) => i.kind === "deleteRelation");

  const verb = (key: string, stored: string) => {
    const rt = relationTypes.find((x) => x.key === key);
    return rt ? relLabel(rt) : stored || key;
  };
  /** "Source — verb → Target", each name kept whole in either page direction. */
  const relationLine = (source: string, label: string, target: string) => (
    <>
      <bdi>{source || "?"}</bdi>{" "}
      <Typography component="span" variant="body2" color="text.secondary">
        — {label}{" "}
        <MaterialSymbol icon="arrow_forward" mirrorInRtl size={14} style={{ verticalAlign: "middle" }} />
      </Typography>{" "}
      <bdi>{target || "?"}</bdi>
    </>
  );
  const describe = (item: SyncItem) => {
    switch (item.kind) {
      case "createCard": {
        const label = typeLabel(types.find((x) => x.key === item.card.type)) || item.card.type;
        return (
          <>
            <bdi>{item.card.name || t("syncPreview.unnamed")}</bdi>{" "}
            <Typography component="span" variant="body2" color="text.secondary">
              ({label})
            </Typography>
          </>
        );
      }
      case "createRelation": {
        const r = item.relation;
        const label = verb(r.relationType, r.relationLabel);
        return r.reversed
          ? relationLine(r.targetName, label, r.sourceName)
          : relationLine(r.sourceName, label, r.targetName);
      }
      case "deleteRelation":
        return relationLine(
          item.removal.sourceName,
          verb(item.removal.relationType, item.removal.relationLabel),
          item.removal.targetName,
        );
      case "changeParent":
        return (
          <>
            <bdi>{item.change.cardName || "?"}</bdi>
            <Typography variant="body2" color="text.secondary">
              {t(item.change.kind === "attach" ? "sync.parentAttach" : "sync.parentDetach", {
                parent: item.change.parentCardName || "?",
              })}
            </Typography>
          </>
        );
    }
  };

  return (
    <Dialog open={plan !== null} onClose={syncing ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{t("syncPreview.title")}</DialogTitle>
      <DialogContent>
        <DialogContentText sx={{ mb: 2 }}>{t("syncPreview.intro")}</DialogContentText>
        <Stack spacing={2}>
          {SECTIONS.map(({ kind, icon }) => {
            const rows = items.filter((i) => i.kind === kind);
            if (rows.length === 0) return null;
            return (
              <Box key={kind} component="section" data-testid={`sync-preview-${kind}`}>
                <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
                  <MaterialSymbol icon={icon} size={18} />
                  <Typography variant="subtitle2" component="h3">
                    {t(`syncPreview.section.${kind}`)} ({rows.length})
                  </Typography>
                </Stack>
                <Box component="ul" sx={{ m: 0, paddingInlineStart: 3.5 }}>
                  {rows.map((item) => (
                    <Box component="li" key={syncItemKey(item)} sx={{ py: 0.5 }}>
                      <Typography
                        variant="body2"
                        component="div"
                        sx={{ overflowWrap: "anywhere", color: item.blocked ? "text.secondary" : "text.primary" }}
                      >
                        {describe(item)}
                      </Typography>
                      {item.blocked && (
                        <Typography variant="caption" color="error" component="div">
                          {t("syncPreview.skipped", { reason: t(`syncPreview.blocked.${item.blocked}`) })}
                        </Typography>
                      )}
                    </Box>
                  ))}
                </Box>
              </Box>
            );
          })}
          {blocked > 0 && (
            <Alert severity="warning">{t("syncPreview.blockedNote", { count: blocked })}</Alert>
          )}
          {deletes && <Alert severity="warning">{t("syncPreview.deleteNote")}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={syncing}>
          {t("common:actions.cancel")}
        </Button>
        <Button
          variant="contained"
          color={deletes ? "warning" : "primary"}
          disabled={syncing || runnable.length === 0}
          startIcon={syncing ? <CircularProgress size={14} color="inherit" /> : undefined}
          onClick={() => onConfirm(runnable)}
        >
          {t("syncPreview.confirm", { count: runnable.length })}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
