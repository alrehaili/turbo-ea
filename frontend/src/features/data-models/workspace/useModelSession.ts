/**
 * One data model open for editing, whatever its kind: the model and view it
 * shows, the semantic content, commands with undo and redo, layout saves,
 * validation and publishing.
 *
 * Semantics come from the server's command API. Layout edits go to the view
 * endpoint and never touch semantics; every semantic edit is a command
 * carrying ``expected_revision`` and an idempotency key, and its server-built
 * inverse feeds undo. The kind-specific workspace bodies (the ERD today) draw
 * from this and add their own canvas, panels and tools.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { api, ApiError } from "@/api/client";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useAuthContext } from "@/hooks/AuthContext";
import type { DmCommandResult, DmContent, DmFinding, DmModelDetail, DmOp, DmView } from "@/types";
import { errorCode, errorText, translatedError } from "./commandErrors";

const UNDO_LIMIT = 100;

/**
 * One undo or redo step: the operations and the idempotency key they are sent
 * with. The key stays with the step until the server accepts it, so a retry
 * after a lost response is answered from the server's record, not applied twice.
 */
export interface HistoryStep {
  ops: DmOp[];
  key: string;
}
const historyStep = (ops: DmOp[]): HistoryStep => ({ ops, key: crypto.randomUUID() });

export type ViewElementsPatch = Record<string, { x: number; y: number; collapsed: boolean } | null>;

export type SessionMessage = { severity: "error" | "warning" | "success"; text: string };

export function useModelSession(modelId: string) {
  const { t } = useTranslation("diagrams");
  const { user } = useAuthContext();
  const perms = user?.permissions ?? {};
  const [detailKey, setDetailKey] = useState(0);
  const detail = useApiQuery<DmModelDetail>(`/data-models/${modelId}`, { refetchKey: detailKey });
  // The role permission is the ceiling; a model shared at View narrows it.
  const sharedToView = detail.data?.my_access === "view";
  const canEdit = !!(perms["*"] || perms["data_models.edit"]) && !sharedToView;
  const canPublish = !!(perms["*"] || perms["data_models.publish"]) && !sharedToView;
  const canManage = detail.data?.my_access === "manage";
  const [shareOpen, setShareOpen] = useState(false);
  const [viewId, setViewId] = useState<string | null>(null);
  const [view, setView] = useState<DmView | null>(null);
  useEffect(() => {
    const views = detail.data?.views ?? [];
    const v = views.find((x) => x.id === viewId) ?? views[0];
    if (v) {
      setViewId(v.id);
      // A model reload sent before a layout save can answer after it. Its copy
      // of the view is then older than the one the save returned; taking it
      // would drop the boxes just placed (an import showed an empty canvas)
      // and make the next save conflict. Keep whichever copy is newer.
      setView((cur) => (cur && cur.id === v.id && cur.view_revision > v.view_revision ? cur : v));
    }
  }, [detail.data, viewId]);

  const [contentKey, setContentKey] = useState(0);
  const content = useApiQuery<DmContent>(viewId ? `/data-models/${modelId}/content?view_id=${viewId}` : null, {
    refetchKey: contentKey,
  });
  const reload = useCallback(() => {
    setContentKey((k) => k + 1);
    setDetailKey((k) => k + 1);
  }, []);
  const reloadContent = useCallback(() => setContentKey((k) => k + 1), []);
  const reloadDetail = useCallback(() => setDetailKey((k) => k + 1), []);

  // One command at a time: the ref answers at once (a double click, a held
  // shortcut), the state drives the UI.
  const pendingRef = useRef(false);
  const [busy, setBusy] = useState(false);
  // Publishing snapshots the model and this view: while it is on its way no
  // edit, undo, redo or layout change may start. Ref for a double click, state
  // for the UI.
  const publishingRef = useRef(false);
  const [publishing, setPublishing] = useState(false);
  // The newest semantic revision this page knows the server holds: from the
  // last command it ran, or the content, whichever is newer. Every command is
  // sent against it, never against content that may not have refreshed yet.
  const revisionRef = useRef<number | null>(null);
  if (content.data && (revisionRef.current === null || content.data.revision > revisionRef.current)) {
    revisionRef.current = content.data.revision;
  }
  // Edits wait until the content shows at least this revision: an editor that
  // builds its next command from content one command behind would undo it.
  const [awaitRevision, setAwaitRevision] = useState(0);
  const syncing = !!content.data && content.data.revision < awaitRevision;
  const [message, setMessage] = useState<SessionMessage | null>(null);
  const [undo, setUndo] = useState<HistoryStep[]>([]);
  const [redo, setRedo] = useState<HistoryStep[]>([]);
  const [findings, setFindings] = useState<DmFinding[] | null>(null);

  // The content could not be read: what is shown may be behind the server,
  // so nothing is edited from it until a reload succeeds.
  const contentStale = !!content.error;

  const readOnly = !canEdit || detail.data?.status === "archived" || busy || syncing || contentStale || publishing;
  /** Layout may change: allowed to edit, and no publication snapshot in flight. */
  const canLayout = canEdit && !publishing;

  /**
   * Send one command. ``kind`` says what it is: a new edit (its inverse goes on
   * the undo stack and clears redo), or the top undo / redo step, which moves
   * to the other stack only once the server has accepted it. A failure leaves
   * both stacks as they were, except a revision conflict: then someone else
   * changed the model and no stored inverse applies any more.
   */
  const run = useCallback(
    async (ops: DmOp[], kind: "fresh" | "undo" | "redo" = "fresh", key?: string): Promise<DmCommandResult | null> => {
      const expected = revisionRef.current;
      if (expected === null || ops.length === 0 || pendingRef.current || publishingRef.current) return null;
      pendingRef.current = true;
      setBusy(true);
      try {
        const res = await api.post<DmCommandResult>(`/data-models/${modelId}/commands`, {
          expected_revision: expected,
          idempotency_key: key ?? crypto.randomUUID(),
          ops,
        });
        revisionRef.current = Math.max(revisionRef.current ?? 0, res.revision);
        setAwaitRevision((r) => Math.max(r, res.revision));
        const inverse = historyStep(res.inverse_ops);
        if (kind === "undo") {
          setUndo((u) => u.slice(0, -1));
          setRedo((r) => [...r, inverse].slice(-UNDO_LIMIT));
        } else if (kind === "redo") {
          setRedo((r) => r.slice(0, -1));
          setUndo((u) => [...u, inverse].slice(-UNDO_LIMIT));
        } else {
          setUndo((u) => [...u, inverse].slice(-UNDO_LIMIT));
          setRedo([]);
        }
        setMessage(null);
        reload();
        return res;
      } catch (err) {
        if (errorCode(err) === "DM_REVISION_CONFLICT") {
          // Someone else changed the model: our inverses no longer apply.
          setUndo([]);
          setRedo([]);
          const current = (err as ApiError).detail as { current_revision?: number } | undefined;
          if (typeof current?.current_revision === "number") {
            const latest = current.current_revision;
            setAwaitRevision((r) => Math.max(r, latest));
          }
          setMessage({ severity: "warning", text: t("dataModels.conflict") });
          reload();
        } else setMessage({ severity: "error", text: translatedError(err, t) });
        return null;
      } finally {
        pendingRef.current = false;
        setBusy(false);
      }
    },
    [modelId, reload, t],
  );

  const doUndo = () => {
    const step = undo[undo.length - 1];
    if (step) void run(step.ops, "undo", step.key);
  };
  const doRedo = () => {
    const step = redo[redo.length - 1];
    if (step) void run(step.ops, "redo", step.key);
  };

  const contentRef = useRef(content.data);
  contentRef.current = content.data;

  // Layout saves go one after another, each against the view the last one
  // returned: two quick drags used to send the same revision and conflict.
  const viewRef = useRef(view);
  viewRef.current = view;
  const viewSaves = useRef<Promise<void>>(Promise.resolve());

  /** Layout-only change: never a semantic command, never in the undo stack. */
  const layoutSaveFailed = useRef(false);
  const savePatch = useCallback(
    async (elements: ViewElementsPatch) => {
      const current = viewRef.current;
      if (!current) return;
      try {
        const next = await api.patch<DmView>(`/data-models/${modelId}/views/${current.id}`, {
          expected_view_revision: current.view_revision,
          elements,
        });
        layoutSaveFailed.current = false;
        viewRef.current = next;
        setView((cur) => (cur && cur.id === next.id && cur.view_revision > next.view_revision ? cur : next));
        // The server sends only the entities placed on the view. A box just
        // placed for an entity the loaded content does not hold (a new one from
        // an import or Add entity, read before it was placed; one shown from a
        // search) has nothing to draw until the content is read again.
        const known = new Set((contentRef.current?.entities ?? []).map((e) => e.id));
        if (Object.entries(elements).some(([id, el]) => el && !known.has(id))) setContentKey((k) => k + 1);
      } catch (err) {
        layoutSaveFailed.current = true;
        setMessage({ severity: "warning", text: errorCode(err) === "DM_VIEW_CONFLICT" ? t("dataModels.viewConflict") : errorText(err) });
        setDetailKey((k) => k + 1);
      }
    },
    [modelId, t],
  );
  const patchView = useCallback(
    (elements: ViewElementsPatch) => {
      // A layout change after the snapshot started would not be in it.
      if (publishingRef.current) return viewSaves.current;
      const next = viewSaves.current.then(() => savePatch(elements));
      viewSaves.current = next;
      return next;
    },
    [savePatch],
  );

  const [validationError, setValidationError] = useState<string | null>(null);
  const [validating, setValidating] = useState(false);
  const [validationRevision, setValidationRevision] = useState<number | null>(null);
  const validationRequest = useRef(0);
  const validate = async () => {
    const request = ++validationRequest.current;
    setValidating(true);
    setValidationError(null);
    setValidationRevision(null);
    setFindings([]);
    try {
      const res = await api.post<{ revision: number; findings: DmFinding[] }>(`/data-models/${modelId}/validate`, {});
      if (request !== validationRequest.current) return;
      setValidationRevision(res.revision);
      setFindings(res.findings);
    } catch (err) {
      if (request !== validationRequest.current) return;
      setValidationError(errorText(err));
    } finally {
      if (request === validationRequest.current) setValidating(false);
    }
  };

  const dismissValidation = () => {
    validationRequest.current += 1;
    setValidating(false);
    setFindings(null);
  };

  const publish = async () => {
    // Publishing while an edit is on its way would snapshot the revision before
    // it; a second click while one is on its way would publish twice.
    if (publishingRef.current || pendingRef.current || syncing) return;
    publishingRef.current = true;
    setPublishing(true);
    try {
      // Layout saves already queued go first, so the snapshot holds the boxes
      // where they were last put. New ones are refused until this is done.
      let queued: Promise<void>;
      do {
        queued = viewSaves.current;
        await queued;
      } while (queued !== viewSaves.current);
      if (layoutSaveFailed.current) throw new Error(t("dataModels.release.layoutFailed"));
      const res = await api.post<{ number: number }>(`/data-models/${modelId}/publish`, {});
      setMessage({ severity: "success", text: t("dataModels.published", { number: res.number }) });
      setDetailKey((k) => k + 1);
    } catch (err) {
      const d = err instanceof ApiError ? (err.detail as { findings?: DmFinding[] }) : undefined;
      if (d?.findings) setFindings(d.findings);
      setMessage({ severity: "error", text: errorText(err) });
    } finally {
      publishingRef.current = false;
      setPublishing(false);
    }
  };

  return {
    modelId,
    detail,
    content,
    view,
    setViewId,
    sharedToView,
    canEdit,
    canPublish,
    canManage,
    shareOpen,
    setShareOpen,
    reloadContent,
    reloadDetail,
    busy,
    publishing,
    syncing,
    contentStale,
    readOnly,
    canLayout,
    message,
    setMessage,
    undo,
    redo,
    findings,
    setFindings,
    validating,
    validationRevision,
    validationError,
    dismissValidation,
    run,
    doUndo,
    doRedo,
    patchView,
    validate,
    publish,
  };
}

export type ModelSession = ReturnType<typeof useModelSession>;

/** True when the model, its content and a view are loaded and nothing failed (see ``WorkspaceGate``). */
export function sessionReady(session: ModelSession): boolean {
  const { detail, content, view } = session;
  return !detail.error && !(content.error && !content.data) && !!detail.data && !!content.data && !!view;
}
