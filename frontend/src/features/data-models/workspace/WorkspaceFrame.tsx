/**
 * What every data-model workspace shares, whatever the model's kind: the page
 * frame, the header (back, name, kind, revision, undo / redo, share, publish),
 * the status banners and the findings dialog. A kind-specific body passes its
 * own tools for the middle of the header and its canvas as children.
 */
import { useState, type ReactNode } from "react";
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
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useApiQuery } from "@/hooks/useApiQuery";
import type { DmFindingObject, DmPublishedRevision } from "@/types";
import { ApiError } from "@/api/client";
import RevisionComparisonDialog from "../RevisionComparisonDialog";
import ModelCardControl from "../ModelCardControl";
import ModelTraceDialog from "../ModelTraceDialog";
import ShareModelDialog from "../ShareModelDialog";
import { errorText } from "./commandErrors";
import FindingsList, { type FindingSection } from "./FindingsList";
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
  publishingBlocked = false,
  focusMode = false,
  onOpenObject,
}: {
  publishingBlocked?: boolean;
  /** The workspace alone, over the whole window. */
  focusMode?: boolean;
  /** Show the element a finding is about; the dialog closes first. */
  onOpenObject?: (object: DmFindingObject, section: FindingSection) => void;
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
  } = session;
  const [review, setReview] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [history, setHistory] = useState(false);
  const [tracing, setTracing] = useState(false);
  const latest = Math.max(0, ...(detail.data?.revisions ?? []).map((r) => r.number));
  const published = useApiQuery<DmPublishedRevision>(latest ? `/data-models/${modelId}/revisions/${latest}` : null);
  const validationCurrent = session.validationRevision === content.data?.revision;
  const blockers = (findings ?? []).filter((f) => f.severity === "error").length;
  const warnings = (findings ?? []).filter((f) => f.severity === "warning").length;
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
        ...(focusMode && {
          position: "fixed",
          inset: 0,
          m: 0,
          height: "100vh",
          "@supports (height: 100dvh)": { height: "100dvh" },
          // Over the app bar, under every dialog and menu.
          zIndex: (th) => th.zIndex.appBar + 1,
          bgcolor: "background.default",
        }),
      }}
    >
      {/* Toolbar, laid out like the BPM process editor's: icon groups split by dividers. */}
      <Stack
        direction="row"
        spacing={0.25}
        alignItems="center"
        sx={{ px: 1, py: 0.5, rowGap: 0.5, borderBottom: 1, borderColor: "divider", bgcolor: "background.paper", flexWrap: "wrap" }}
      >
        <Tooltip title={t("dataModels.backToList")}>
          <IconButton component={RouterLink} to="/data-models" size="small" aria-label={t("dataModels.backToList")}>
            <MaterialSymbol icon="arrow_back" mirrorInRtl size={20} />
          </IconButton>
        </Tooltip>
        <MaterialSymbol icon="schema" size={20} />
        <Typography variant="subtitle1" component="h1" dir="auto" noWrap title={detail.data.name} sx={{ maxWidth: 320, fontWeight: 600 }}>
          {detail.data.name}
        </Typography>
        <Chip size="small" label={t(`dataModels.kind.${detail.data.kind}`)} />
        <ModelCardControl model={detail.data} canEdit={session.canEdit} onChanged={session.reloadDetail} />
        <Tooltip title={t("dataModels.release.working")}>
          <Chip size="small" variant="outlined" label={t("dataModels.release.draft", { n: content.data.revision })} />
        </Tooltip>
        {/* A design never published says so in its state chip already. */}
        {(latest > 0 || !detail.data.architecture_state || detail.data.architecture_state === "observed") && (
          <Chip size="small" color={latest ? "success" : "default"} variant="outlined" label={latest ? t("dataModels.release.latest", { n: latest }) : t("dataModels.release.unpublished")} />
        )}
        {latest > 0 && published.data && (
          <Typography variant="caption" color="text.secondary">
            {t(published.data.source_revision === content.data.revision ? "dataModels.release.sameSemantic" : "dataModels.release.changed")}
          </Typography>
        )}
        <ToolbarDivider />
        <ToolButton label={t("dataModels.undo")} shortcut="Ctrl+Z" icon="undo" disabled={readOnly || undo.length === 0} onClick={doUndo} />
        <ToolButton label={t("dataModels.redo")} shortcut="Ctrl+Y" icon="redo" disabled={readOnly || redo.length === 0} onClick={doRedo} />
        <ToolbarDivider />
        {tools}
        <ToolbarDivider />
        <Button size="small" startIcon={<span aria-hidden="true"><MaterialSymbol icon="rule" size={18} /></span>} disabled={session.validating || publishing} onClick={() => void session.validate()}>
          {t("dataModels.validate")}
        </Button>
        <ToolButton label={t("dataModels.cardLink.trace.open")} icon="account_tree" onClick={() => setTracing(true)} />
        <ToolButton label={t("dataModels.release.history")} icon="history" onClick={() => setHistory(true)} />
        <ToolButton label={t("dataModels.compare.title")} icon="difference" disabled={!latest} onClick={() => setComparing(true)} />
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
            onClick={() => { setReview(true); void session.validate(); }}
            disabled={busy || syncing || contentStale || publishing || publishingBlocked || session.validating || detail.data.status === "archived"}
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
      {tracing && <ModelTraceDialog modelId={modelId} onClose={() => setTracing(false)} />}
      {comparing && <RevisionComparisonDialog modelId={modelId} revisions={detail.data.revisions} draftKey={`${content.data.revision}:${session.view?.id}:${session.view?.view_revision}`} unsaved={publishingBlocked || busy || syncing || contentStale} onClose={() => setComparing(false)} />}
      <Dialog open={history} onClose={() => setHistory(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{t("dataModels.release.history")}</DialogTitle>
        <DialogContent>
          <Alert severity="info">{t("dataModels.release.immutable")}</Alert>
          {!latest && <Typography sx={{ mt: 2 }}>{t("dataModels.release.unpublished")}</Typography>}
          <Stack spacing={1} sx={{ mt: 2 }}>
            {[...(detail.data.revisions ?? [])].sort((a, b) => b.number - a.number).map((r) => (
              <Button key={r.number} variant="outlined" component={RouterLink} to={`/data-models/${modelId}/revisions/${r.number}`} sx={{ justifyContent: "space-between", textAlign: "start" }}>
                {t("dataModels.release.published", { n: r.number })}{r.number === latest ? ` · ${t("dataModels.release.latestBadge")}` : ""}
                <Typography component="span" variant="caption">{r.published_at ? new Date(r.published_at).toLocaleString() : "—"}</Typography>
              </Button>
            ))}
          </Stack>
        </DialogContent>
        <DialogActions><Button disabled={!latest} onClick={() => { setHistory(false); setComparing(true); }}>{t("dataModels.compare.title")}</Button><Button onClick={() => setHistory(false)}>{t("dataModels.close")}</Button></DialogActions>
      </Dialog>

      <Dialog open={findings !== null} onClose={() => { if (!publishing) { session.dismissValidation(); setReview(false); } }} maxWidth="md" fullWidth>
        <DialogTitle>{t(review ? "dataModels.release.review" : "dataModels.findings")}</DialogTitle>
        <DialogContent>
          {review && <Alert severity="info" sx={{ mb: 2 }}>{t("dataModels.release.snapshot", { n: latest + 1 })}</Alert>}
          {session.validationError && <Alert severity="error" sx={{ mb: 2 }}>{session.validationError}</Alert>}
          {session.validating ? <LinearProgress aria-label={t("dataModels.validate")} /> : <>
            <Stack direction="row" spacing={1} sx={{ mb: 2 }}>
              <Chip color={blockers ? "error" : "success"} label={t("dataModels.release.blockers", { count: blockers })} />
              <Chip color={warnings ? "warning" : "default"} label={t("dataModels.release.warnings", { count: warnings })} />
            </Stack>
            {!validationCurrent && <Alert severity="warning">{t("dataModels.release.recheck")}</Alert>}
            {validationCurrent && findings?.length === 0 && <Alert severity="success">{t("dataModels.noFindings")}</Alert>}
          </>}
          {!!findings?.length && (
            <FindingsList
              findings={findings}
              content={content.data}
              onOpen={onOpenObject && !publishing ? (object, section) => {
                session.dismissValidation();
                setReview(false);
                onOpenObject(object, section);
              } : undefined}
            />
          )}
        </DialogContent>
        <DialogActions>
          <Button disabled={session.validating || publishing} onClick={() => void session.validate()}>{t("dataModels.validate")}</Button>
          <Button disabled={publishing} onClick={() => { session.dismissValidation(); setReview(false); }}>{t("dataModels.close")}</Button>
          {review && <Button variant="contained" disabled={!validationCurrent || session.validating || blockers > 0 || busy || syncing || contentStale || publishingBlocked || publishing} onClick={async () => { setReview(false); session.dismissValidation(); await session.publish(); }}>{t("dataModels.release.confirm", { n: latest + 1 })}</Button>}
        </DialogActions>
      </Dialog>
    </Box>
  );
}
