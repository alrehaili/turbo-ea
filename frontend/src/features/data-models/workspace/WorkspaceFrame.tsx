/**
 * What every data-model workspace shares, whatever the model's kind: the page
 * frame, the header (back, name, kind, revision, undo / redo, share, publish),
 * the status banners and the findings dialog. A kind-specific body passes its
 * own tools for the middle of the header and its canvas as children.
 */
import type { ReactNode } from "react";
import { Link as RouterLink } from "react-router";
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
import Divider from "@mui/material/Divider";
import IconButton from "@mui/material/IconButton";
import LinearProgress from "@mui/material/LinearProgress";
import List from "@mui/material/List";
import ListItemText from "@mui/material/ListItemText";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { ApiError } from "@/api/client";
import ShareModelDialog from "../ShareModelDialog";
import { errorText } from "./commandErrors";
import type { ModelSession } from "./useModelSession";

export function ToolbarDivider() {
  return <Divider orientation="vertical" flexItem sx={{ mx: 0.5, my: 0.5 }} />;
}

/** An icon button whose name is its label; the tooltip adds the hint and shortcut. */
export function ToolButton({
  label,
  icon,
  onClick,
  disabled = false,
  hint,
  shortcut,
}: {
  label: string;
  icon: string;
  onClick: () => void;
  disabled?: boolean;
  hint?: string;
  shortcut?: string;
}) {
  const tip = [hint ?? label, shortcut ? `(${shortcut})` : ""].filter(Boolean).join(" ");
  return (
    <Tooltip title={tip}>
      <span>
        <IconButton size="small" aria-label={label} disabled={disabled} onClick={onClick}>
          <MaterialSymbol icon={icon} size={20} />
        </IconButton>
      </span>
    </Tooltip>
  );
}

/**
 * What to show instead of a workspace while the model cannot be: an error
 * with a way back or a retry, or a progress bar. ``null`` once it is loaded.
 */
export function WorkspaceGate({ session }: { session: ModelSession }) {
  const { t } = useTranslation("diagrams");
  const { detail, content, view } = session;
  if (detail.error) {
    // A model id that no longer exists (deleted, or a reset database behind a
    // bookmarked or restored link) gets a way back, not a bare error.
    const gone = detail.error instanceof ApiError && detail.error.status === 404;
    return (
      <Alert
        severity={gone ? "warning" : "error"}
        action={
          <Button component={RouterLink} to="/data-models" color="inherit" size="small">
            {t("dataModels.backToList")}
          </Button>
        }
      >
        {gone ? t("dataModels.modelGone") : errorText(detail.error)}
      </Alert>
    );
  }
  if (content.error && !content.data) {
    return (
      <Alert
        severity="error"
        data-testid="dm-content-error"
        action={
          <Button color="inherit" size="small" onClick={session.reloadContent} disabled={content.loading}>
            {t("dataModels.retry")}
          </Button>
        }
      >
        {t("dataModels.contentLoadFailed")} {errorText(content.error)}
      </Alert>
    );
  }
  if (!detail.data || !content.data || !view) return <LinearProgress />;
  return null;
}

export default function WorkspaceFrame({
  session,
  tools,
  children,
}: {
  session: ModelSession;
  /** Header controls between undo / redo and share / publish. */
  tools: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation("diagrams");
  const {
    modelId,
    detail,
    content,
    readOnly,
    undo,
    redo,
    doUndo,
    doRedo,
    canManage,
    canPublish,
    busy,
    syncing,
    contentStale,
    publishing,
    sharedToView,
    message,
    setMessage,
    findings,
    setFindings,
  } = session;
  if (!detail.data || !content.data) return null;

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        // Fill the window under the app bar; cancel the page padding like the diagram editor.
        height: "calc(100vh - 64px)",
        "@supports (height: 100dvh)": { height: "calc(100dvh - 64px)" },
        m: { xs: -1.5, sm: -3 },
        overflow: "hidden",
      }}
    >
      {/* Toolbar, laid out like the BPM process editor's: icon groups split by dividers. */}
      <Stack
        direction="row"
        spacing={0.5}
        alignItems="center"
        sx={{ px: 1.5, py: 0.75, borderBottom: 1, borderColor: "divider", bgcolor: "background.paper", flexWrap: "wrap" }}
      >
        <Tooltip title={t("dataModels.backToList")}>
          <IconButton component={RouterLink} to="/data-models" size="small" aria-label={t("dataModels.backToList")}>
            <MaterialSymbol icon="arrow_back" size={20} />
          </IconButton>
        </Tooltip>
        <MaterialSymbol icon="schema" size={20} />
        <Typography variant="subtitle1" component="h1" dir="auto" noWrap sx={{ maxWidth: 320, fontWeight: 600 }}>
          {detail.data.name}
        </Typography>
        <Chip size="small" label={t(`dataModels.kind.${detail.data.kind}`)} />
        <Chip size="small" variant="outlined" label={t("dataModels.revision", { n: content.data.revision })} />
        <ToolbarDivider />
        <ToolButton label={t("dataModels.undo")} shortcut="Ctrl+Z" icon="undo" disabled={readOnly || undo.length === 0} onClick={doUndo} />
        <ToolButton label={t("dataModels.redo")} shortcut="Ctrl+Y" icon="redo" disabled={readOnly || redo.length === 0} onClick={doRedo} />
        <ToolbarDivider />
        {tools}
        {canManage && (
          <Tooltip title={t("dataModels.share.menu")}>
            <IconButton
              size="small"
              aria-label={t("dataModels.share.menu")}
              color={detail.data?.access === "restricted" ? "primary" : "default"}
              onClick={() => session.setShareOpen(true)}
            >
              <MaterialSymbol icon={detail.data?.access === "restricted" ? "lock" : "share"} size={20} />
            </IconButton>
          </Tooltip>
        )}
        {canPublish && (
          <Button
            variant="contained"
            size="small"
            onClick={session.publish}
            disabled={busy || syncing || contentStale || publishing}
            aria-busy={publishing}
            startIcon={publishing ? <CircularProgress size={16} color="inherit" /> : <MaterialSymbol icon="publish" size={18} />}
            sx={{ ml: 1 }}
          >
            {publishing ? t("dataModels.publishing") : t("dataModels.publish")}
          </Button>
        )}
      </Stack>
      {(busy || syncing || publishing) && <LinearProgress />}
      {canManage && (
        <ShareModelDialog
          open={session.shareOpen}
          modelId={modelId}
          modelName={detail.data?.name ?? ""}
          onClose={() => session.setShareOpen(false)}
          onSaved={session.reloadDetail}
        />
      )}
      {sharedToView && (
        <Alert severity="info" sx={{ borderRadius: 0 }}>
          {t("dataModels.share.viewOnlyBanner")}
        </Alert>
      )}
      {contentStale && (
        <Alert
          severity="warning"
          data-testid="dm-content-stale"
          sx={{ borderRadius: 0 }}
          action={
            <Button color="inherit" size="small" onClick={session.reloadContent} disabled={content.loading}>
              {t("dataModels.retry")}
            </Button>
          }
        >
          {t("dataModels.contentStale")}
        </Alert>
      )}
      {message && (
        <Alert severity={message.severity} onClose={() => setMessage(null)} sx={{ borderRadius: 0 }}>
          {message.text}
        </Alert>
      )}
      {children}

      <Dialog open={findings !== null} onClose={() => setFindings(null)} maxWidth="md" fullWidth>
        <DialogTitle>{t("dataModels.findings")}</DialogTitle>
        <DialogContent>
          {findings?.length === 0 && <Alert severity="success">{t("dataModels.noFindings")}</Alert>}
          <List dense>
            {findings?.map((f, i) => (
              <ListItemText
                key={`${f.code}-${i}`}
                primary={`${f.severity.toUpperCase()} · ${f.code}`}
                secondary={f.message}
                slotProps={{ primary: { color: f.severity === "error" ? "error" : "text.primary" } }}
              />
            ))}
          </List>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setFindings(null)}>{t("dataModels.close")}</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
