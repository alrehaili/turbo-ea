/**
 * Data Models → Explore catalog: a read-only physical ERD of tables an
 * administrator connected from OpenMetadata.
 *
 * The page only reads. It writes nothing to Turbo EA, keeps nothing in
 * browser storage, and draws exactly what the backend projection says:
 * unknown nullability stays unknown, a composite key's order stays
 * unverified, a referenced table outside the selection is a boundary stub
 * and one outside the authorized scope is a count, never a name. The one
 * write is "Save as physical draft" (`SaveDraftDialog`), which a person with
 * `data_models.edit` and `data_models.import` confirms after a preview.
 */
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useSearchParams } from "react-router";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import Divider from "@mui/material/Divider";
import FormControlLabel from "@mui/material/FormControlLabel";
import LinearProgress from "@mui/material/LinearProgress";
import Link from "@mui/material/Link";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { ReactFlowProvider, type EdgeTypes, type NodeTypes } from "@xyflow/react";
import MaterialSymbol from "@/components/MaterialSymbol";
import { hasPermission } from "@/components/RequirePermission";
import { ApiError } from "@/api/client";
import { useAuthContext } from "@/hooks/AuthContext";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import type {
  CatalogConnectionSummary,
  CatalogGraph,
  CatalogLineageStatus,
  CatalogTablePage,
  CatalogTableRow,
  DmReverseSource,
} from "@/types";
import ErdCanvas from "../ErdCanvas";
import { layoutTables, toFlow } from "./catalogGraphAdapter";
import PhysicalFkEdge, { describeFk } from "./PhysicalFkEdge";
import PhysicalTableNode, { physicalNodeCallbacks } from "./PhysicalTableNode";
import SaveDraftDialog from "./SaveDraftDialog";

const NODE_TYPES: NodeTypes = { catalogTable: PhysicalTableNode };
const EDGE_TYPES: EdgeTypes = { catalogFk: PhysicalFkEdge };

function apiErrorCode(err: Error | null): { status?: number; code?: string; message?: string } {
  if (err instanceof ApiError) {
    const d = (err.detail && typeof err.detail === "object" ? err.detail : {}) as { code?: string; message?: string };
    return { status: err.status, code: d.code, message: d.message };
  }
  return { message: err?.message };
}

function Inspector({
  graph,
  tableId,
  relationshipId,
  connectionId,
  schemaId,
}: {
  graph: CatalogGraph;
  tableId: string | null;
  relationshipId: string | null;
  connectionId: string;
  schemaId: string;
}) {
  const { t } = useTranslation("diagrams");
  const table = graph.tables.find((x) => x.id === tableId) ?? null;
  const rel = graph.relationships.find((r) => r.id === relationshipId) ?? null;
  const lineagePath =
    table && table.role !== "boundary"
      ? `/catalog/connections/${connectionId}/tables/${table.source_id}/lineage?schema=${schemaId}`
      : null;
  const lineage = useApiQuery<CatalogLineageStatus>(lineagePath, { keepPreviousData: false });
  const byId = new Map(graph.tables.map((x) => [x.id, x]));

  if (rel) {
    const child = byId.get(rel.child_table_id);
    const parent = byId.get(rel.parent_table_id);
    return (
      <Stack spacing={1} data-testid="catalog-inspector-fk">
        <Typography variant="subtitle2">{t("dataModels.catalog.foreignKey")}</Typography>
        <Typography variant="body2">{describeFk(rel, child?.name ?? "", parent?.name ?? "", t)}</Typography>
        <Typography variant="caption" color="text.secondary">
          {t(`dataModels.catalog.childMaxBasis.${rel.child_max_basis}`)}
        </Typography>
        {rel.parent_optionality === "unknown" && (
          <Alert severity="warning" variant="outlined">
            {t("dataModels.catalog.optionalityUnknownHelp")}
          </Alert>
        )}
        {rel.relationship_type && (
          <Typography variant="caption" color="text.secondary">
            {t("dataModels.catalog.sourceRelationshipType")}: <span dir="ltr">{rel.relationship_type}</span>
          </Typography>
        )}
      </Stack>
    );
  }
  if (!table) {
    return (
      <Stack spacing={1}>
        <Typography variant="subtitle2">{t("dataModels.catalog.findings")}</Typography>
        {graph.findings.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            {t("dataModels.catalog.noFindings")}
          </Typography>
        ) : (
          graph.findings.map((f) => (
            <Alert key={f.code} severity={f.severity === "warning" ? "warning" : "info"} variant="outlined" data-finding={f.code}>
              {t(`dataModels.catalog.finding.${f.code}`, { count: f.count, of: f.of })}
            </Alert>
          ))
        )}
        {graph.unsupported.length > 0 && (
          <>
            <Typography variant="subtitle2" sx={{ pt: 1 }}>
              {t("dataModels.catalog.unsupported")}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {t("dataModels.catalog.unsupportedHelp")}
            </Typography>
            <Stack direction="row" spacing={0.5} sx={{ flexWrap: "wrap", gap: 0.5 }}>
              {graph.unsupported.map((u) => (
                <Chip key={u} size="small" variant="outlined" label={<span dir="ltr">{u}</span>} />
              ))}
            </Stack>
          </>
        )}
      </Stack>
    );
  }
  return (
    <Stack spacing={1} data-testid="catalog-inspector-table">
      <Typography variant="subtitle2" dir="ltr" sx={{ textAlign: "start" }}>
        {table.name}
      </Typography>
      <Typography variant="caption" dir="ltr" color="text.secondary" sx={{ wordBreak: "break-all", textAlign: "start" }}>
        {table.fqn}
      </Typography>
      <Typography variant="body2">
        {t(`dataModels.catalog.role.${table.role}`)} · {t("dataModels.catalog.columnsCount", { count: table.column_count })}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {t("dataModels.catalog.catalogVersion", { version: table.catalog_version ?? "—" })}
        {table.catalog_updated_at ? ` · ${new Date(table.catalog_updated_at).toLocaleString()}` : ""}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {t("dataModels.catalog.fetchedAt", { when: new Date(graph.fetched_at).toLocaleString() })}
      </Typography>
      {!table.constraints_reported && <Alert severity="info">{t("dataModels.catalog.constraintsNotReported")}</Alert>}
      {table.foreign_keys_out_of_scope > 0 && (
        <Alert severity="info" icon={<MaterialSymbol icon="lock" size={20} />}>
          {t("dataModels.catalog.outOfScopeFks", { count: table.foreign_keys_out_of_scope })}
        </Alert>
      )}
      {table.foreign_keys_parent_missing > 0 && (
        <Alert severity="warning">{t("dataModels.catalog.parentMissing", { count: table.foreign_keys_parent_missing })}</Alert>
      )}
      {table.source_link && (
        <Link href={table.source_link} target="_blank" rel="noopener noreferrer" variant="body2">
          {t("dataModels.catalog.openInCatalog")}
        </Link>
      )}
      <Divider />
      <Typography variant="subtitle2">{t("dataModels.catalog.lineage")}</Typography>
      {lineagePath === null && (
        <Typography variant="body2" color="text.secondary">
          {t("dataModels.catalog.lineageBoundary")}
        </Typography>
      )}
      {lineage.loading && <LinearProgress />}
      {lineage.error && <Alert severity="warning">{t("dataModels.catalog.lineageState.unavailable")}</Alert>}
      {lineage.data && (
        <Box data-testid="catalog-lineage" data-state={lineage.data.state}>
          <Typography variant="body2">{t(`dataModels.catalog.lineageState.${lineage.data.state}`)}</Typography>
          {lineage.data.state === "edges" && (
            <>
              {lineage.data.upstream.map((n) => (
                <Typography key={`u-${n.fqn}`} variant="caption" display="block" dir="ltr" sx={{ textAlign: "start" }}>
                  ↑ {n.name}
                </Typography>
              ))}
              {lineage.data.downstream.map((n) => (
                <Typography key={`d-${n.fqn}`} variant="caption" display="block" dir="ltr" sx={{ textAlign: "start" }}>
                  ↓ {n.name}
                </Typography>
              ))}
            </>
          )}
          {lineage.data.filtered_out > 0 && (
            <Typography variant="caption" color="text.secondary" display="block">
              {t("dataModels.catalog.lineageFiltered", { count: lineage.data.filtered_out })}
            </Typography>
          )}
        </Box>
      )}
    </Stack>
  );
}

function ExplorerCanvas({
  graph,
  connectionId,
  schemaId,
  source,
  canSave,
}: {
  graph: CatalogGraph;
  connectionId: string;
  schemaId: string;
  /** What was opened; `null` while nothing is. */
  source: DmReverseSource | null;
  canSave: boolean;
}) {
  const { t } = useTranslation("diagrams");
  const [saving, setSaving] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [selTable, setSelTable] = useState<string | null>(null);
  const [selRel, setSelRel] = useState<string | null>(null);
  const [layoutKey, setLayoutKey] = useState(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const positions = useMemo(() => layoutTables(graph, collapsed), [graph, layoutKey]);
  const flow = useMemo(
    () => toFlow(graph, positions, collapsed, { tableId: selTable, relationshipId: selRel }),
    [graph, positions, collapsed, selTable, selRel],
  );
  const [nodes, setNodes] = useState(flow.nodes);
  useEffect(() => setNodes(flow.nodes), [flow.nodes]);

  useEffect(() => {
    physicalNodeCallbacks.onToggleCollapse = (id) =>
      setCollapsed((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    return () => {
      physicalNodeCallbacks.onToggleCollapse = undefined;
    };
  }, []);

  return (
    <Box sx={{ display: "flex", flex: 1, minHeight: 0 }}>
      <Box sx={{ flex: 1, position: "relative", minWidth: 0 }} data-testid="catalog-canvas" dir="ltr">
        <ErdCanvas
          nodes={nodes}
          edges={flow.edges}
          nodeTypes={NODE_TYPES}
          edgeTypes={EDGE_TYPES}
          onNodesChange={(changes) =>
            // Local, session-only arrangement: positions are never saved.
            setNodes((prev) =>
              prev.map((n) => {
                const c = changes.find((x) => x.type === "position" && x.id === n.id);
                return c && c.type === "position" && c.position ? { ...n, position: c.position } : n;
              }),
            )
          }
          nodesConnectable={false}
          edgesFocusable
          elementsSelectable
          deleteKeyCode={null}
          onNodeClick={(_e, n) => {
            setSelTable(n.id);
            setSelRel(null);
          }}
          onEdgeClick={(_e, e) => {
            setSelRel(e.id);
            setSelTable(null);
          }}
          onPaneClick={() => {
            setSelTable(null);
            setSelRel(null);
          }}
        />
        <Stack direction="row" spacing={1} sx={{ position: "absolute", top: 8, insetInlineEnd: 8, zIndex: 5 }}>
          <Button size="small" variant="outlined" sx={{ bgcolor: "background.paper" }} onClick={() => setLayoutKey((k) => k + 1)}>
            {t("dataModels.catalog.rearrange")}
          </Button>
          <Tooltip title={canSave ? "" : t("dataModels.reverse.needsPermission")}>
            <span>
              <Button
                size="small"
                variant="contained"
                disabled={!canSave || !source}
                onClick={() => setSaving(true)}
                data-testid="catalog-save-draft"
              >
                {t("dataModels.catalog.saveDraft")}
              </Button>
            </span>
          </Tooltip>
        </Stack>
      </Box>
      <Paper
        variant="outlined"
        square
        sx={{ width: 320, flexShrink: 0, p: 2, overflow: "auto", borderTop: 0, borderBottom: 0, borderInlineEnd: 0 }}
      >
        <Inspector graph={graph} tableId={selTable} relationshipId={selRel} connectionId={connectionId} schemaId={schemaId} />
      </Paper>
      {source && (
        <SaveDraftDialog
          open={saving}
          onClose={() => setSaving(false)}
          source={source}
          defaultName={t("dataModels.reverse.defaultName", { schema: graph.schema.fqn.split(".").pop() })}
          layout={() => Object.fromEntries(nodes.map((n) => [n.id, { x: n.position.x, y: n.position.y }]))}
        />
      )}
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
  const [search, setSearch] = useState("");
  const [q, pending] = useDebouncedValue(search, 300);
  const [cursor, setCursor] = useState<string | null>(null);
  const [rows, setRows] = useState<CatalogTableRow[]>([]);
  const [chosen, setChosen] = useState<Map<string, CatalogTableRow>>(() => new Map());
  const [parents, setParents] = useState(true);
  const [graphRequest, setGraphRequest] = useState<string | null>(null);
  const [graphSource, setGraphSource] = useState<DmReverseSource | null>(null);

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

  // A new connection, schema or search starts the list again.
  useEffect(() => {
    setCursor(null);
    setRows([]);
  }, [connectionId, schemaId, q]);
  useEffect(() => {
    setChosen(new Map());
    setGraphRequest(null);
    setGraphSource(null);
  }, [connectionId, schemaId]);

  const listPath =
    connection && schema
      ? `/catalog/connections/${connection.id}/tables?schema=${schema.id}&limit=50` +
        (q ? `&q=${encodeURIComponent(q)}` : "") +
        (cursor ? `&cursor=${encodeURIComponent(cursor)}` : "")
      : null;
  const page = useApiQuery<CatalogTablePage>(listPath, { keepPreviousData: false });
  useEffect(() => {
    if (!page.data) return;
    setRows((prev) => (cursor ? [...prev, ...page.data!.items.filter((i) => !prev.some((p) => p.id === i.id))] : page.data!.items));
  }, [page.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const graph = useApiQuery<CatalogGraph>(graphRequest, { keepPreviousData: true });
  const max = connection?.max_tables ?? 50;

  const toggle = (row: CatalogTableRow) =>
    setChosen((prev) => {
      const next = new Map(prev);
      if (next.has(row.id)) next.delete(row.id);
      else if (next.size < max) next.set(row.id, row);
      return next;
    });

  const open = () => {
    if (!connection || !schema || chosen.size === 0) return;
    setGraphSource({
      connection_id: connection.id,
      schema_id: schema.id,
      table_ids: [...chosen.keys()],
      closure: parents ? "parents" : "none",
    });
    setGraphRequest(
      `/catalog/connections/${connection.id}/graph?schema=${schema.id}&tables=${[...chosen.keys()].join(",")}` +
        `&closure=${parents ? "parents" : "none"}`,
    );
  };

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
  const listErr = page.error ? apiErrorCode(page.error) : null;

  return (
    <Box sx={{ display: "flex", flexDirection: "column", height: "calc(100vh - 64px)" }}>
      <Stack direction="row" alignItems="center" spacing={1} sx={{ px: 2, py: 1, borderBottom: 1, borderColor: "divider", flexWrap: "wrap", gap: 1 }}>
        <Button component={RouterLink} to="/data-models" size="small" startIcon={<MaterialSymbol icon="arrow_back" size={18} />}>
          {t("dataModels.title")}
        </Button>
        <Typography variant="h6" sx={{ mr: 2 }}>
          {t("dataModels.catalog.title")}
        </Typography>
        <Chip size="small" icon={<MaterialSymbol icon="visibility" size={16} />} label={t("dataModels.catalog.readOnly")} />
        <Box sx={{ flex: 1 }} />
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
              {c.last_check_status === "failed" ? ` — ${t("dataModels.catalog.unhealthy")}` : ""}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          select
          size="small"
          label={t("dataModels.catalog.schema")}
          value={schema?.id ?? ""}
          onChange={(e) => setParams({ connection: connectionId, schema: e.target.value }, { replace: true })}
          sx={{ minWidth: 220 }}
        >
          {(connection?.schemas ?? []).map((s) => (
            <MenuItem key={s.id} value={s.id} dir="ltr">
              {s.fqn}
            </MenuItem>
          ))}
        </TextField>
      </Stack>
      {connection?.last_check_status === "failed" && (
        <Alert severity="warning" square>
          {t("dataModels.catalog.healthFailed")}
        </Alert>
      )}
      {connection && connection.schemas.length === 0 && (
        <Alert severity="info" square>
          {t("dataModels.catalog.noSchemas")}
        </Alert>
      )}
      <Box sx={{ display: "flex", flex: 1, minHeight: 0 }}>
        <Paper
          variant="outlined"
          square
          sx={{ width: 300, flexShrink: 0, display: "flex", flexDirection: "column", borderTop: 0, borderBottom: 0, borderInlineStart: 0 }}
        >
          <Box sx={{ p: 1.5 }}>
            <TextField
              size="small"
              fullWidth
              label={t("dataModels.catalog.searchTables")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <FormControlLabel
              control={<Switch size="small" checked={parents} onChange={(e) => setParents(e.target.checked)} />}
              label={<Typography variant="body2">{t("dataModels.catalog.includeParents")}</Typography>}
              sx={{ mt: 1 }}
            />
            <Typography variant="caption" color="text.secondary" display="block">
              {t("dataModels.catalog.selectedOf", { count: chosen.size, max })}
              {page.data ? ` · ${t("dataModels.catalog.tablesInSchema", { count: page.data.total })}` : ""}
            </Typography>
            <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
              <Button variant="contained" size="small" disabled={chosen.size === 0} onClick={open} data-testid="catalog-open">
                {t("dataModels.catalog.open")}
              </Button>
              <Button size="small" disabled={chosen.size === 0} onClick={() => setChosen(new Map())}>
                {t("dataModels.catalog.clear")}
              </Button>
              {graphRequest && (
                <Button size="small" onClick={graph.refetch} startIcon={<MaterialSymbol icon="refresh" size={16} />}>
                  {t("dataModels.catalog.refresh")}
                </Button>
              )}
            </Stack>
          </Box>
          {(page.loading || pending) && <LinearProgress />}
          {listErr && (
            <Alert severity="error" sx={{ m: 1 }}>
              {listErr.status === 403 ? t("dataModels.catalog.scopeDenied") : listErr.message ?? t("dataModels.catalog.loadFailed")}
            </Alert>
          )}
          <List dense sx={{ overflow: "auto", flex: 1 }} data-testid="catalog-table-list">
            {rows.map((r) => (
              <ListItemButton key={r.id} onClick={() => toggle(r)} disabled={!chosen.has(r.id) && chosen.size >= max}>
                <ListItemIcon sx={{ minWidth: 32 }}>
                  <Checkbox edge="start" size="small" checked={chosen.has(r.id)} tabIndex={-1} disableRipple />
                </ListItemIcon>
                <ListItemText
                  primary={<span dir="ltr">{r.name}</span>}
                  secondary={t("dataModels.catalog.rowSummary", { columns: r.column_count, fks: r.foreign_key_count })}
                />
                {!r.constraints_reported && (
                  <Tooltip title={t("dataModels.catalog.constraintsNotReported")}>
                    <Box component="span" sx={{ display: "flex", color: "info.main" }}>
                      <MaterialSymbol icon="info" size={16} />
                    </Box>
                  </Tooltip>
                )}
              </ListItemButton>
            ))}
            {page.data && rows.length === 0 && (
              <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
                {t("dataModels.catalog.noTables")}
              </Typography>
            )}
            {page.data?.next_cursor && (
              <Box sx={{ p: 1, textAlign: "center" }}>
                <Button size="small" onClick={() => setCursor(page.data!.next_cursor)}>
                  {t("dataModels.catalog.loadMore")}
                </Button>
              </Box>
            )}
          </List>
        </Paper>
        <Box sx={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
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
          {graph.data && (
            <Stack direction="row" spacing={2} sx={{ px: 2, py: 0.5, borderBottom: 1, borderColor: "divider" }} data-testid="catalog-counts">
              <Typography variant="caption">
                {t("dataModels.catalog.counts", {
                  tables: graph.data.tables.length,
                  relationships: graph.data.relationships.length,
                  boundary: graph.data.counts.boundary,
                })}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {t("dataModels.catalog.fetchedAt", { when: new Date(graph.data.fetched_at).toLocaleString() })}
              </Typography>
            </Stack>
          )}
          {graph.data && connection && schema ? (
            <ReactFlowProvider key={graph.data.content_hash}>
              <ExplorerCanvas
                graph={graph.data}
                connectionId={connection.id}
                schemaId={schema.id}
                source={graphSource}
                canSave={canSaveDraft}
              />
            </ReactFlowProvider>
          ) : (
            !graph.loading && (
              <Box sx={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", p: 4 }}>
                <Typography color="text.secondary" data-testid="catalog-empty">
                  {t("dataModels.catalog.pickTables")}
                </Typography>
              </Box>
            )
          )}
        </Box>
      </Box>
    </Box>
  );
}
