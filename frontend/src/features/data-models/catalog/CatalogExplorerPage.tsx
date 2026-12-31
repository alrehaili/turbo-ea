/**
 * Data Models → Explore catalog: a read-only physical ERD of tables an
 * administrator connected from OpenMetadata, in a three-panel workspace —
 * the catalog tree on the left, the diagram in the middle, the inspector on
 * the right. The workspace fills the window under the app bar; each side
 * panel scrolls on its own, can be resized and folded away.
 *
 * The page only reads. It writes nothing to Turbo EA and keeps only view
 * preferences in browser storage (panel widths, display mode); it draws
 * exactly what the backend projection says: unknown nullability stays
 * unknown, a composite key's order stays unverified, a referenced table
 * outside the selection is a boundary stub and one outside the authorized
 * scope is a count, never a name. The one write is "Save as physical draft"
 * (`SaveDraftDialog`), which a person with `data_models.edit` and
 * `data_models.import` confirms after a preview.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useSearchParams } from "react-router";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Breadcrumbs from "@mui/material/Breadcrumbs";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import LinearProgress from "@mui/material/LinearProgress";
import Link from "@mui/material/Link";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { ReactFlowProvider } from "@xyflow/react";
import MaterialSymbol from "@/components/MaterialSymbol";
import { hasPermission } from "@/components/RequirePermission";
import { ApiError } from "@/api/client";
import { useAuthContext } from "@/hooks/AuthContext";
import { useApiQuery } from "@/hooks/useApiQuery";
import type { CatalogConnectionSummary, CatalogGraph, DmReverseSource } from "@/types";
import type { Point } from "../erdLayout";
import CatalogDiagram from "./CatalogDiagram";
import CatalogInspector from "./CatalogInspector";
import CatalogTreePanel from "./CatalogTreePanel";
import { useElementWidth } from "../useElementWidth";
import { catalogLayout } from "./catalogLayout";
import { PANEL_LIMITS, readChosenWidth, readOpen, writeOpen, writeWidth, type PanelSide } from "./catalogPrefs";
import { referencedTables, selectionChanged, type SelectedTable } from "./catalogTree";
import SaveDraftDialog from "./SaveDraftDialog";
import SavedModelsMenu from "./SavedModelsMenu";
import WorkspaceSidePanel from "./WorkspaceSidePanel";

function apiErrorCode(err: Error | null): { status?: number; code?: string; message?: string } {
  if (err instanceof ApiError) {
    const d = (err.detail && typeof err.detail === "object" ? err.detail : {}) as { code?: string; message?: string };
    return { status: err.status, code: d.code, message: d.message };
  }
  return { message: err?.message };
}

/** Fill the window under the app bar, cancelling the layout's padding like the model designer. */
const FILL = {
  display: "flex",
  flexDirection: "column",
  height: "calc(100vh - 64px)",
  "@supports (height: 100dvh)": { height: "calc(100dvh - 64px)" },
  m: { xs: -1.5, sm: -3 },
  overflow: "hidden",
} as const;

/**
 * One side panel's state. ``docked`` is the person's stored open / closed
 * choice, used where the panel docks; ``floating`` is whether it is open over
 * the diagram where it floats — for this visit only, closed to begin with.
 * ``chosen`` is the width they dragged it to, or ``null`` (the layout picks).
 */
function usePanel(side: PanelSide) {
  const [docked, setDocked] = useState(() => readOpen(side));
  const [floating, setFloating] = useState(false);
  const [chosen, setChosen] = useState<number | null>(() => readChosenWidth(side));
  return {
    docked,
    floating,
    chosen,
    setDocked: (v: boolean) => {
      setDocked(v);
      writeOpen(side, v);
    },
    setFloating,
    setChosen,
    commitWidth: (w: number) => {
      setChosen(w);
      writeWidth(side, w);
    },
  };
}

function StatusChip({ status }: { status: string | null }) {
  const { t } = useTranslation("diagrams");
  const ok = status === "ok";
  const failed = status === "failed";
  return (
    <Chip
      size="small"
      variant="outlined"
      data-testid="catalog-connection-status"
      color={ok ? "success" : failed ? "warning" : "default"}
      icon={
        <Box component="span" sx={{ display: "flex", paddingInlineStart: "4px", fontSize: 10, color: ok ? "success.main" : failed ? "warning.main" : "text.disabled" }}>
          ●
        </Box>
      }
      label={t(ok ? "dataModels.catalog.status.ok" : failed ? "dataModels.catalog.status.failed" : "dataModels.catalog.status.unchecked")}
    />
  );
}

function EmptyDiagram({ children }: { children: ReactNode }) {
  return (
    <Box sx={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", p: 4, minHeight: 0, overflow: "auto" }} data-testid="catalog-empty">
      {children}
    </Box>
  );
}

export default function CatalogExplorerPage() {
  const { t } = useTranslation("diagrams");
  const { user } = useAuthContext();
  const [params, setParams] = useSearchParams();
  const connections = useApiQuery<CatalogConnectionSummary[]>("/catalog/connections");
  const connectionId = params.get("connection") ?? "";
  const schemaId = params.get("schema") ?? "";
  // Picks per schema: changing schema keeps each schema's own selection.
  const [selections, setSelections] = useState<Map<string, Map<string, SelectedTable>>>(() => new Map());
  const [parents, setParents] = useState(true);
  const [graphRequest, setGraphRequest] = useState<string | null>(null);
  const [graphSource, setGraphSource] = useState<DmReverseSource | null>(null);
  const [selTable, setSelTable] = useState<string | null>(null);
  const [selRel, setSelRel] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const positionsRef = useRef<() => Record<string, Point>>(() => ({}));
  const left = usePanel("catalog");
  const right = usePanel("inspector");
  // Each side panel docks or floats by the measured width (catalogLayout).
  const [bodyEl, setBodyEl] = useState<HTMLDivElement | null>(null);
  const [toolbarHeight, setToolbarHeight] = useState(0);
  const layout = catalogLayout(
    useElementWidth(bodyEl),
    { catalog: left.chosen, inspector: right.chosen },
    { catalog: left.docked, inspector: right.docked },
  );
  const leftFloats = layout.catalog.mode === "overlay";
  const rightFloats = layout.inspector.mode === "overlay";
  const leftOpen = leftFloats ? left.floating : left.docked;
  const rightOpen = rightFloats ? right.floating : right.docked;
  const setPanel = (side: PanelSide, value: boolean) => {
    const [p, floats, other, otherFloats] =
      side === "catalog" ? [left, leftFloats, right, rightFloats] : [right, rightFloats, left, leftFloats];
    if (!floats) return p.setDocked(value);
    p.setFloating(value);
    // Two floating panels would cover each other: opening one closes the other.
    if (value && otherFloats) other.setFloating(false);
  };
  // Where the inspector floats, picking a table or a relationship brings it
  // forward (not remembered as a choice); where it docks, nothing moves.
  const inspect = (picked: string | null) => {
    if (picked && rightFloats) setPanel("inspector", true);
  };
  const closeFloating = () => {
    if (leftFloats) left.setFloating(false);
    if (rightFloats) right.setFloating(false);
  };

  const usable = (connections.data ?? []).filter((c) => c.enabled && c.configured);
  const connection = usable.find((c) => c.id === connectionId) ?? null;
  const schema = connection?.schemas.find((s) => s.id === schemaId) ?? null;

  // Default to the first usable connection and schema.
  useEffect(() => {
    if (!connections.data) return;
    const c = connection ?? usable[0];
    if (!c) return;
    const s = c.schemas.find((x) => x.id === schemaId) ?? c.schemas[0];
    if (c.id !== connectionId || (s && s.id !== schemaId)) {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set("connection", c.id);
          if (s) next.set("schema", s.id);
          return next;
        },
        { replace: true },
      );
    }
  }, [connections.data, connectionId, schemaId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Another connection is another catalog: nothing carries over.
  useEffect(() => {
    setSelections(new Map());
    setGraphRequest(null);
    setGraphSource(null);
  }, [connectionId]);

  const graph = useApiQuery<CatalogGraph>(graphRequest, { keepPreviousData: true });
  const max = connection?.max_tables ?? 50;
  const chosen = selections.get(schemaId) ?? new Map<string, SelectedTable>();
  // The open diagram belongs to the schema it was opened in.
  const graphData = graph.data && graph.data.schema.id === schemaId ? graph.data : null;
  // What is open is what the server returned, not what was last asked for: a
  // refused update (over the limit, out of scope) leaves the previous diagram.
  const openedIds = useMemo(
    () => (graphData ? graphData.tables.filter((x) => x.role === "selected").map((x) => x.source_id) : null),
    [graphData],
  );
  const openedSource: DmReverseSource | null = useMemo(() => {
    if (!graphData || !openedIds) return null;
    const asked = graphSource;
    if (asked && asked.closure === graphData.closure && !selectionChanged(asked.table_ids, openedIds)) return asked;
    return { connection_id: graphData.connection.id, schema_id: graphData.schema.id, table_ids: openedIds, closure: graphData.closure };
  }, [graphData, openedIds, graphSource]);
  const stale =
    selectionChanged(chosen.keys(), openedIds) || (graphData ? graphData.closure !== (parents ? "parents" : "none") : true);
  const diagramIds = useMemo(() => new Set((graphData?.tables ?? []).map((x) => x.source_id)), [graphData]);
  const referenced = useMemo(() => (graphData && schema ? referencedTables(graphData, schema.fqn) : []), [graphData, schema]);

  useEffect(() => {
    setSelTable(null);
    setSelRel(null);
  }, [graph.data?.content_hash]);

  const open = () => {
    if (!connection || !schema || chosen.size === 0) return;
    const ids = [...chosen.keys()];
    setGraphSource({ connection_id: connection.id, schema_id: schema.id, table_ids: ids, closure: parents ? "parents" : "none" });
    setGraphRequest(
      `/catalog/connections/${connection.id}/graph?schema=${schema.id}&tables=${ids.join(",")}` +
        `&closure=${parents ? "parents" : "none"}`,
    );
  };
  const openLabel = graphData ? (stale ? t("dataModels.catalog.updateDiagram") : t("dataModels.catalog.diagramUpToDate")) : t("dataModels.catalog.open");

  const canManage = hasPermission(user?.permissions, "catalog.manage");
  const canSaveDraft =
    hasPermission(user?.permissions, "data_models.edit") && hasPermission(user?.permissions, "data_models.import");

  // ---- distinct states -------------------------------------------------
  if (connections.error) {
    const e = apiErrorCode(connections.error);
    return (
      <Box sx={{ p: 3 }}>
        <Alert severity={e.status === 403 ? "warning" : "error"}>
          {e.status === 403 ? t("dataModels.catalog.noPermission") : t("dataModels.catalog.loadFailed")}
        </Alert>
      </Box>
    );
  }
  if (connections.loading && !connections.data) return <LinearProgress />;
  if (usable.length === 0) {
    return (
      <Box sx={{ p: 3 }} data-testid="catalog-no-connection">
        <Alert severity="info">
          {t("dataModels.catalog.noConnection")}{" "}
          {canManage && (
            <Link component={RouterLink} to="/admin/settings?tab=integrations&integration=openmetadata">
              {t("dataModels.catalog.configure")}
            </Link>
          )}
        </Alert>
      </Box>
    );
  }

  const graphErr = graph.error ? apiErrorCode(graph.error) : null;
  const findings = graphData?.findings ?? [];
  const warnings = findings.filter((f) => f.severity === "warning").length;

  return (
    <Box sx={FILL} data-testid="catalog-workspace">
      {/* Header: where we are, which catalog, that it is read-only. */}
      <Stack
        direction="row"
        alignItems="center"
        spacing={1.5}
        sx={{ px: 2, py: 1, borderBottom: 1, borderColor: "divider", bgcolor: "background.paper", flexWrap: "wrap", rowGap: 1, flexShrink: 0 }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Breadcrumbs sx={{ "& .MuiBreadcrumbs-li": { fontSize: 13 } }}>
            <Typography variant="body2" color="text.secondary">
              {t("dataModels.catalog.architecture")}
            </Typography>
            <Link component={RouterLink} to="/data-models" variant="body2" underline="hover" color="text.secondary">
              {t("dataModels.title")}
            </Link>
            <Typography variant="body2" color="text.primary">
              {t("dataModels.catalog.title")}
            </Typography>
          </Breadcrumbs>
          <Stack direction="row" alignItems="center" spacing={1} sx={{ mt: 0.25 }}>
            <Typography variant="h6" sx={{ lineHeight: 1.3 }}>
              {t("dataModels.catalog.title")}
            </Typography>
            <Chip size="small" icon={<MaterialSymbol icon="visibility" size={16} />} label={t("dataModels.catalog.readOnly")} />
          </Stack>
        </Box>
        <Box sx={{ flex: 1 }} />
        <Stack direction="row" alignItems="center" spacing={1}>
          <MaterialSymbol icon="hub" size={18} />
          {usable.length > 1 ? (
            <TextField
              select
              size="small"
              label={t("dataModels.catalog.connection")}
              value={connection?.id ?? ""}
              onChange={(e) => setParams({ connection: e.target.value }, { replace: true })}
              sx={{ minWidth: 200 }}
            >
              {usable.map((c) => (
                <MenuItem key={c.id} value={c.id}>
                  {c.name}
                </MenuItem>
              ))}
            </TextField>
          ) : (
            <Typography variant="body2" sx={{ fontWeight: 600 }} dir="ltr">
              {connection?.name}
            </Typography>
          )}
          <Tooltip
            title={
              connection?.last_check_at
                ? t("dataModels.catalog.status.checkedAt", { when: new Date(connection.last_check_at).toLocaleString() })
                : ""
            }
          >
            <span>
              <StatusChip status={connection?.last_check_status ?? null} />
            </span>
          </Tooltip>
        </Stack>
      </Stack>

      {/* Summary bar: what the diagram holds, and the one write. */}
      <Stack
        direction="row"
        alignItems="center"
        spacing={1.5}
        sx={{ px: 2, minHeight: 44, borderBottom: 1, borderColor: "divider", bgcolor: "background.paper", flexShrink: 0, flexWrap: "wrap", rowGap: 0.5 }}
        data-testid="catalog-counts"
      >
        {graphData ? (
          <>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              {[
                t("dataModels.catalog.tablesCount", { count: graphData.tables.length }),
                t("dataModels.catalog.columnsCount", { count: graphData.counts.columns }),
                t("dataModels.catalog.relationshipsCount", { count: graphData.relationships.length }),
              ].join(" · ")}
            </Typography>
            {graphData.counts.boundary > 0 && (
              <Typography variant="body2" color="text.secondary">
                {t("dataModels.catalog.boundaryCount", { count: graphData.counts.boundary })}
              </Typography>
            )}
            {findings.length > 0 && (
              <Chip
                size="small"
                variant="outlined"
                color={warnings ? "warning" : "info"}
                icon={<MaterialSymbol icon={warnings ? "warning" : "info"} size={16} />}
                label={t("dataModels.catalog.findingsInDiagram", { count: findings.length })}
                onClick={() => {
                  setSelTable(null);
                  setSelRel(null);
                  setPanel("inspector", true);
                }}
                data-testid="catalog-findings-chip"
              />
            )}
            <Typography variant="caption" color="text.secondary" sx={{ display: { xs: "none", lg: "block" } }}>
              {t("dataModels.catalog.fetchedAt", { when: new Date(graphData.fetched_at).toLocaleString() })}
            </Typography>
          </>
        ) : (
          <Typography variant="body2" color="text.secondary">
            {t("dataModels.catalog.noDiagramYet")}
          </Typography>
        )}
        <Box sx={{ flex: 1 }} />
        {connection && schema && (
          <>
            <Typography variant="body2" color="text.secondary" dir="ltr" data-testid="catalog-source">
              {[schema.database, schema.name].filter(Boolean).join(" · ")}
            </Typography>
            <SavedModelsMenu connection={connection.name} schemaFqn={schema.fqn} />
          </>
        )}
        {graphData && (
          <Tooltip title={t("dataModels.catalog.refreshHelp")}>
            <Button size="small" onClick={graph.refetch} startIcon={<MaterialSymbol icon="refresh" size={16} />} disabled={graph.loading}>
              {t("dataModels.catalog.refresh")}
            </Button>
          </Tooltip>
        )}
        <Tooltip title={canSaveDraft ? t("dataModels.catalog.saveDraftHelp") : t("dataModels.reverse.needsPermission")}>
          <span>
            <Button
              size="small"
              variant="contained"
              disabled={!canSaveDraft || !openedSource}
              onClick={() => setSaving(true)}
              startIcon={<MaterialSymbol icon="save" size={16} />}
              sx={{ whiteSpace: "nowrap" }}
              data-testid="catalog-save-draft"
            >
              {t("dataModels.catalog.saveDraft")}
            </Button>
          </span>
        </Tooltip>
      </Stack>

      {connection?.last_check_status === "failed" && (
        <Alert severity="warning" square sx={{ py: 0, flexShrink: 0 }}>
          {t("dataModels.catalog.healthFailed")}
        </Alert>
      )}
      {connection && connection.schemas.length === 0 && (
        <Alert severity="info" square sx={{ flexShrink: 0 }}>
          {t("dataModels.catalog.noSchemas")}
        </Alert>
      )}

      <Box ref={setBodyEl} sx={{ display: "flex", flex: 1, minHeight: 0, position: "relative" }} data-testid="catalog-body">
        {/* Start: the catalog. */}
        {connection && (
          <WorkspaceSidePanel
            side="start"
            mode={layout.catalog.mode}
            open={leftOpen}
            width={layout.catalog.width}
            minWidth={PANEL_LIMITS.catalog.min}
            maxWidth={layout.catalog.maxWidth}
            title={t("dataModels.catalog.catalogPanel")}
            openLabel={t("dataModels.catalog.showCatalog")}
            closeLabel={t("dataModels.catalog.hideCatalog")}
            resizeLabel={t("dataModels.catalog.resizeCatalog")}
            onOpen={() => setPanel("catalog", true)}
            onClose={() => setPanel("catalog", false)}
            onResize={left.setChosen}
            onCommit={left.commitWidth}
            overlayTop={graphData ? toolbarHeight : 0}
            testId="catalog-side-panel"
          >
            <Box sx={{ flex: 1, minHeight: 0 }}>
              <CatalogTreePanel
                connection={connection}
                activeSchemaId={schemaId}
                onActivateSchema={(id) => setParams({ connection: connectionId, schema: id }, { replace: true })}
                selections={selections}
                onSelectionChange={(sid, update) =>
                  setSelections((prev) => {
                    const m = new Map(prev);
                    m.set(sid, update(prev.get(sid) ?? new Map()));
                    return m;
                  })
                }
                max={max}
                diagramIds={diagramIds}
                referenced={referenced}
                includeParents={parents}
                onIncludeParents={setParents}
                onOpen={() => {
                  open();
                  // A floating catalog gives the diagram back once it is opened.
                  if (leftFloats) left.setFloating(false);
                }}
                openLabel={openLabel}
                stale={stale}
              />
            </Box>
          </WorkspaceSidePanel>
        )}

        {/* Middle: the diagram. */}
        <Box sx={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0 }}>
          {graph.loading && <LinearProgress />}
          {graphErr && (
            <Alert severity={graphErr.status === 403 ? "warning" : "error"} square data-testid="catalog-graph-error">
              {graphErr.code === "CATALOG_LIMIT_EXCEEDED"
                ? t("dataModels.catalog.limitExceeded")
                : graphErr.status === 403
                  ? t("dataModels.catalog.scopeDenied")
                  : graphErr.message ?? t("dataModels.catalog.loadFailed")}
            </Alert>
          )}
          {graphData && connection && schema ? (
            <ReactFlowProvider key={graphData.content_hash}>
              <CatalogDiagram
                graph={graphData}
                selTable={selTable}
                selRel={selRel}
                onSelectTable={(id) => {
                  setSelTable(id);
                  setSelRel(null);
                  inspect(id);
                }}
                onSelectRelationship={(id) => {
                  setSelRel(id);
                  if (id) setSelTable(null);
                  inspect(id);
                }}
                onPaneClick={closeFloating}
                onOpen={open}
                openLabel={openLabel}
                canOpen={chosen.size > 0}
                stale={stale}
                // The update lives in the catalog's footer; only while that is out of sight does the toolbar carry it.
                showUpdate={!leftOpen}
                onToolbarHeight={setToolbarHeight}
                positionsRef={positionsRef}
              />
            </ReactFlowProvider>
          ) : (
            !graph.loading && (
              <EmptyDiagram>
                <Stack spacing={1.5} alignItems="center" sx={{ maxWidth: 460, textAlign: "center" }}>
                  <Box sx={{ color: "text.disabled" }}>
                    <MaterialSymbol icon="schema" size={56} />
                  </Box>
                  <Typography variant="h6">{t("dataModels.catalog.emptyTitle")}</Typography>
                  <Box component="ol" sx={{ textAlign: "start", m: 0, paddingInlineStart: "20px", color: "text.secondary", "& li": { py: 0.25 } }}>
                    <li>{t("dataModels.catalog.emptyStep1")}</li>
                    <li>{t("dataModels.catalog.emptyStep2")}</li>
                    <li>{t("dataModels.catalog.emptyStep3")}</li>
                  </Box>
                  <Typography variant="caption" color="text.secondary">
                    {t("dataModels.catalog.emptyReadOnly")}
                  </Typography>
                  <Button
                    variant="contained"
                    disabled={chosen.size === 0}
                    onClick={open}
                    startIcon={<MaterialSymbol icon="schema" size={18} />}
                    sx={{ whiteSpace: "nowrap" }}
                  >
                    {chosen.size > 0 ? t("dataModels.catalog.openCount", { count: chosen.size }) : t("dataModels.catalog.open")}
                  </Button>
                  {!leftOpen && (
                    <Button size="small" onClick={() => setPanel("catalog", true)}>
                      {t("dataModels.catalog.showCatalog")}
                    </Button>
                  )}
                </Stack>
              </EmptyDiagram>
            )
          )}
        </Box>

        {/* End: the inspector. */}
        <WorkspaceSidePanel
          side="end"
          mode={layout.inspector.mode}
          open={rightOpen}
          width={layout.inspector.width}
          minWidth={PANEL_LIMITS.inspector.min}
          maxWidth={layout.inspector.maxWidth}
          title={t("dataModels.catalog.inspector")}
          openLabel={t("dataModels.catalog.showInspector")}
          closeLabel={t("dataModels.catalog.hideInspector")}
          resizeLabel={t("dataModels.catalog.resizeInspector")}
          onOpen={() => setPanel("inspector", true)}
          onClose={() => setPanel("inspector", false)}
          onResize={right.setChosen}
          onCommit={right.commitWidth}
          overlayTop={graphData ? toolbarHeight : 0}
          testId="catalog-inspector-panel"
        >
          <Box sx={{ flex: 1, minHeight: 0, overflow: "auto" }} data-testid="catalog-inspector-scroll">
            {graphData && connection && schema ? (
              <CatalogInspector
                graph={graphData}
                tableId={selTable}
                relationshipId={selRel}
                connectionId={connection.id}
                schemaId={schema.id}
                selectedCount={chosen.size}
                onSelectTable={(id) => {
                  setSelTable(id);
                  setSelRel(null);
                }}
                onSelectRelationship={(id) => {
                  setSelRel(id);
                  setSelTable(null);
                }}
              />
            ) : (
              <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
                {t("dataModels.catalog.inspectorEmpty")}
              </Typography>
            )}
          </Box>
        </WorkspaceSidePanel>
      </Box>

      {openedSource && graphData && (
        <SaveDraftDialog
          open={saving}
          onClose={() => setSaving(false)}
          source={openedSource}
          defaultName={t("dataModels.reverse.defaultName", { schema: [schema?.database, schema?.name ?? graphData.schema.fqn.split(".").pop()].filter(Boolean).join(" · ") })}
          layout={() => positionsRef.current()}
        />
      )}
    </Box>
  );
}
