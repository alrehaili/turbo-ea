/**
 * The explorer's right panel. It shows what the selection is:
 *
 * - nothing → the diagram summary: counts, metadata quality, when it was read;
 * - a table → tabs: Overview, Columns, Relationships, Lineage, Governance and
 *   Metadata quality;
 * - a foreign key → both ends, its cardinality and what the source left out.
 *
 * Everything comes from the graph the backend projected (and the lineage
 * endpoint). What the projection does not read — descriptions, owners,
 * classifications, constraint names — is said to be not read, never filled
 * in. The diagram's metadata findings stay one click away from any selection.
 */
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Divider from "@mui/material/Divider";
import LinearProgress from "@mui/material/LinearProgress";
import Link from "@mui/material/Link";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemText from "@mui/material/ListItemText";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useApiQuery } from "@/hooks/useApiQuery";
import type { CatalogGraph, CatalogGraphRelationship, CatalogGraphTable, CatalogLineageStatus } from "@/types";
import { describeFk } from "./PhysicalFkEdge";
import { KeyBadge, NullMark } from "./PhysicalTableNode";
import { columnBadges, nullText } from "./catalogColumns";
import { humanizeKey, tableQuality } from "./catalogQuality";

export type InspectorTab = "overview" | "columns" | "relationships" | "lineage" | "governance" | "quality";
const TABS: InspectorTab[] = ["overview", "columns", "relationships", "lineage", "governance", "quality"];

interface Props {
  graph: CatalogGraph;
  tableId: string | null;
  relationshipId: string | null;
  connectionId: string;
  schemaId: string;
  /** Tables picked in the catalog panel for this schema. */
  selectedCount: number;
  onSelectTable: (id: string | null) => void;
  onSelectRelationship: (id: string) => void;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Box sx={{ display: "grid", gridTemplateColumns: "minmax(96px, 38%) 1fr", gap: 1, py: 0.5 }}>
      <Typography variant="caption" color="text.secondary" sx={{ pt: "2px" }}>
        {label}
      </Typography>
      <Typography variant="body2" component="div" sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
        {children}
      </Typography>
    </Box>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <Typography variant="overline" color="text.secondary" component="div" sx={{ lineHeight: 2, mt: 1 }}>
      {children}
    </Typography>
  );
}

function NotRead({ children }: { children: ReactNode }) {
  return (
    <Typography variant="body2" color="text.secondary" sx={{ fontStyle: "italic" }}>
      {children}
    </Typography>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** The source link with the host it points at, so an address only the server can reach is visible as such. */
function SourceLink({ href }: { href: string }) {
  const { t } = useTranslation("diagrams");
  return (
    <Tooltip describeChild title={t("dataModels.catalog.openInCatalogHost", { host: hostOf(href) })}>
      <Link href={href} target="_blank" rel="noopener noreferrer" variant="body2" sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}>
        {t("dataModels.catalog.openInCatalog")}
        <MaterialSymbol icon="open_in_new" size={14} />
      </Link>
    </Tooltip>
  );
}

function Finding({ severity, children, testId }: { severity: "info" | "warning"; children: ReactNode; testId?: string }) {
  return (
    <Alert severity={severity} variant="outlined" sx={{ py: 0, "& .MuiAlert-message": { py: 0.75 } }} data-finding={testId}>
      {children}
    </Alert>
  );
}

/** The diagram-wide findings and what the projection does not read. */
function QualitySummary({ graph }: { graph: CatalogGraph }) {
  const { t } = useTranslation("diagrams");
  return (
    <Stack spacing={1}>
      {graph.findings.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          {t("dataModels.catalog.noFindings")}
        </Typography>
      ) : (
        graph.findings.map((f) => (
          <Finding key={f.code} severity={f.severity === "warning" ? "warning" : "info"} testId={f.code}>
            {t(`dataModels.catalog.finding.${f.code}`, { count: f.count, of: f.of })}
          </Finding>
        ))
      )}
      {graph.unsupported.length > 0 && (
        <>
          <SectionTitle>{t("dataModels.catalog.unsupported")}</SectionTitle>
          <Typography variant="caption" color="text.secondary">
            {t("dataModels.catalog.unsupportedHelp")}
          </Typography>
          <Stack direction="row" sx={{ flexWrap: "wrap", gap: 0.5 }} data-testid="catalog-unsupported">
            {graph.unsupported.map((u) => (
              <Tooltip key={u} title={<span dir="ltr">{u}</span>}>
                <Chip size="small" variant="outlined" label={t(`dataModels.catalog.unsupportedLabel.${u}`, { defaultValue: humanizeKey(u) })} />
              </Tooltip>
            ))}
          </Stack>
        </>
      )}
    </Stack>
  );
}

function DiagramSummary({ graph, selectedCount }: { graph: CatalogGraph; selectedCount: number }) {
  const { t } = useTranslation("diagrams");
  const warnings = graph.findings.filter((f) => f.severity === "warning").length;
  const stats: [string, number, string][] = [
    [t("dataModels.catalog.stat.selected"), selectedCount, "check_box"],
    [t("dataModels.catalog.stat.displayed"), graph.tables.length, "table"],
    [t("dataModels.catalog.stat.columns"), graph.counts.columns, "view_column"],
    [t("dataModels.catalog.stat.foreignKeys"), graph.relationships.length, "link"],
    [t("dataModels.catalog.stat.boundary"), graph.counts.boundary, "border_style"],
    [t("dataModels.catalog.stat.parents"), graph.counts.closure, "account_tree"],
  ];
  return (
    <Stack spacing={1.5} data-testid="catalog-inspector-summary">
      <Box>
        <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
          {t("dataModels.catalog.diagramSummary")}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {t("dataModels.catalog.summaryHint")}
        </Typography>
      </Box>
      <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1 }}>
        {stats.map(([label, value, icon]) => (
          <Box key={label} sx={{ border: 1, borderColor: "divider", borderRadius: 1, px: 1.25, py: 1 }} data-stat={icon}>
            <Stack direction="row" alignItems="center" spacing={0.5} sx={{ color: "text.secondary" }}>
              <MaterialSymbol icon={icon} size={16} />
              <Typography variant="caption" noWrap>
                {label}
              </Typography>
            </Stack>
            <Typography variant="h6" sx={{ lineHeight: 1.4 }}>
              {value}
            </Typography>
          </Box>
        ))}
      </Box>
      <Box>
        <SectionTitle>
          {t("dataModels.catalog.metadataQuality")}
          {warnings > 0 && ` · ${t("dataModels.catalog.warningsCount", { count: warnings })}`}
        </SectionTitle>
        <QualitySummary graph={graph} />
      </Box>
      <Divider />
      <Typography variant="caption" color="text.secondary">
        {t("dataModels.catalog.fetchedAt", { when: new Date(graph.fetched_at).toLocaleString() })}
        {" · "}
        <span dir="ltr">{graph.connection.name}</span>
      </Typography>
    </Stack>
  );
}

function RelationshipView({ graph, rel, onSelectTable }: { graph: CatalogGraph; rel: CatalogGraphRelationship; onSelectTable: (id: string) => void }) {
  const { t } = useTranslation("diagrams");
  const byId = new Map(graph.tables.map((x) => [x.id, x]));
  const child = byId.get(rel.child_table_id);
  const parent = byId.get(rel.parent_table_id);
  const end = (title: string, table: CatalogGraphTable | undefined, columns: string[]) => (
    <Box sx={{ border: 1, borderColor: "divider", borderRadius: 1, p: 1.25 }}>
      <Typography variant="caption" color="text.secondary">
        {title}
      </Typography>
      <Stack direction="row" alignItems="center" spacing={0.5}>
        <MaterialSymbol icon="table" size={16} />
        <Link component="button" variant="body2" dir="ltr" sx={{ fontWeight: 600 }} onClick={() => table && onSelectTable(table.id)}>
          {table?.name ?? "—"}
        </Link>
      </Stack>
      <Typography variant="body2" dir="ltr" sx={{ fontFamily: "monospace", textAlign: "start", mt: 0.5 }}>
        {columns.join(", ")}
      </Typography>
    </Box>
  );
  return (
    <Stack spacing={1.25} data-testid="catalog-inspector-fk">
      <Stack direction="row" alignItems="center" spacing={1}>
        <MaterialSymbol icon="link" size={20} />
        <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
          {t("dataModels.catalog.foreignKey")}
        </Typography>
      </Stack>
      {end(t("dataModels.catalog.sourceEnd"), child, rel.child_columns)}
      <Box sx={{ textAlign: "center", color: "text.secondary" }}>
        <MaterialSymbol icon="arrow_downward" size={18} />
      </Box>
      {end(t("dataModels.catalog.referencedEnd"), parent, rel.parent_columns)}
      <Typography variant="body2">{describeFk(rel, child?.name ?? "", parent?.name ?? "", t)}</Typography>
      <Box>
        <Field label={t("dataModels.catalog.cardinality")}>
          {t("dataModels.catalog.cardinalityValue", {
            childMax: t(`dataModels.catalog.childMax.${rel.child_max}`),
            optionality: t(`dataModels.catalog.optionality.${rel.parent_optionality}`),
          })}
        </Field>
        <Field label={t("dataModels.catalog.parentKey")}>{t(`dataModels.catalog.parentKeyKind.${rel.parent_key}`)}</Field>
        <Field label={t("dataModels.catalog.constraintName")}>
          <NotRead>{t("dataModels.catalog.notReported")}</NotRead>
        </Field>
        {rel.relationship_type && (
          <Field label={t("dataModels.catalog.sourceRelationshipType")}>
            <span dir="ltr">{rel.relationship_type}</span>
          </Field>
        )}
      </Box>
      <SectionTitle>{t("dataModels.catalog.verification")}</SectionTitle>
      <Finding severity="info">{t(`dataModels.catalog.childMaxBasis.${rel.child_max_basis}`)}</Finding>
      {rel.parent_optionality === "unknown" && <Finding severity="warning">{t("dataModels.catalog.optionalityUnknownHelp")}</Finding>}
      {rel.parent_key === "none_reported" && <Finding severity="warning">{t("dataModels.catalog.parentKeyNoneHelp")}</Finding>}
      {parent?.role === "boundary" && <Finding severity="info">{t("dataModels.catalog.parentBoundaryHelp")}</Finding>}
    </Stack>
  );
}

function LineageTab({ table, connectionId, schemaId }: { table: CatalogGraphTable; connectionId: string; schemaId: string }) {
  const { t } = useTranslation("diagrams");
  const lineagePath =
    table.role !== "boundary"
      ? `/catalog/connections/${connectionId}/tables/${table.source_id}/lineage?schema=${schemaId}`
      : null;
  const lineage = useApiQuery<CatalogLineageStatus>(lineagePath, { keepPreviousData: false });
  const nodeList = (title: string, icon: string, items: { name: string; fqn: string }[]) => (
    <>
      <SectionTitle>
        {title} ({items.length})
      </SectionTitle>
      {items.length === 0 ? (
        <NotRead>{t("dataModels.catalog.lineageNone")}</NotRead>
      ) : (
        items.map((n) => (
          <Tooltip key={n.fqn} title={<span dir="ltr">{n.fqn}</span>} placement="left">
            <Stack direction="row" spacing={0.5} alignItems="center">
              <MaterialSymbol icon={icon} size={16} />
              <Typography variant="body2" dir="ltr" noWrap sx={{ textAlign: "start" }}>
                {n.name}
              </Typography>
            </Stack>
          </Tooltip>
        ))
      )}
    </>
  );
  return (
    <Stack spacing={1} data-testid="catalog-lineage-tab">
      {lineagePath === null && <NotRead>{t("dataModels.catalog.lineageBoundary")}</NotRead>}
      {lineage.loading && <LinearProgress />}
      {lineage.error && <Alert severity="warning">{t("dataModels.catalog.lineageState.unavailable")}</Alert>}
      {lineage.data && (
        <Box data-testid="catalog-lineage" data-state={lineage.data.state}>
          <Typography variant="body2">{t(`dataModels.catalog.lineageState.${lineage.data.state}`)}</Typography>
          {lineage.data.state === "edges" && (
            <>
              {nodeList(t("dataModels.catalog.upstream"), "north_west", lineage.data.upstream)}
              {nodeList(t("dataModels.catalog.downstream"), "south_east", lineage.data.downstream)}
            </>
          )}
          {lineage.data.filtered_out > 0 && (
            <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>
              {t("dataModels.catalog.lineageFiltered", { count: lineage.data.filtered_out })}
            </Typography>
          )}
          {lineage.data.source_link && (
            <Box sx={{ mt: 1 }}>
              <SourceLink href={lineage.data.source_link} />
            </Box>
          )}
        </Box>
      )}
    </Stack>
  );
}

function TableView({
  graph,
  table,
  connectionId,
  schemaId,
  onSelectRelationship,
  onSelectTable,
  tab,
  setTab,
}: {
  graph: CatalogGraph;
  table: CatalogGraphTable;
  connectionId: string;
  schemaId: string;
  onSelectRelationship: (id: string) => void;
  onSelectTable: (id: string | null) => void;
  tab: InspectorTab;
  setTab: (tab: InspectorTab) => void;
}) {
  const { t } = useTranslation("diagrams");
  const byId = new Map(graph.tables.map((x) => [x.id, x]));
  const outgoing = graph.relationships.filter((r) => r.child_table_id === table.id);
  const incoming = graph.relationships.filter((r) => r.parent_table_id === table.id && r.child_table_id !== table.id);
  const quality = tableQuality(graph, table, t);
  const warnings = quality.items.filter((i) => i.severity === "warning").length;

  const relList = (items: CatalogGraphRelationship[], dir: "out" | "in") =>
    items.length === 0 ? (
      <NotRead>{dir === "out" ? t("dataModels.catalog.noOutgoing") : t("dataModels.catalog.noIncoming")}</NotRead>
    ) : (
      <List dense disablePadding>
        {items.map((r) => {
          const other = byId.get(dir === "out" ? r.parent_table_id : r.child_table_id);
          return (
            <ListItemButton key={r.id} onClick={() => onSelectRelationship(r.id)} sx={{ borderRadius: 1, px: 1 }} data-rel={r.id}>
              <MaterialSymbol icon={dir === "out" ? "arrow_outward" : "call_received"} size={16} />
              <ListItemText
                sx={{ m: 0, paddingInlineStart: "8px" }}
                primary={<span dir="ltr">{other?.name ?? "—"}</span>}
                secondary={
                  <span dir="ltr" style={{ fontFamily: "monospace" }}>
                    {r.child_columns.join(", ")} → {r.parent_columns.join(", ")}
                  </span>
                }
              />
              {r.parent_optionality === "unknown" && (
                <Tooltip title={t("dataModels.catalog.optionalityUnknownHelp")}>
                  <Box component="span" sx={{ color: "warning.main", fontWeight: 700 }}>
                    ?
                  </Box>
                </Tooltip>
              )}
            </ListItemButton>
          );
        })}
      </List>
    );

  return (
    <Stack spacing={1} data-testid="catalog-inspector-table" sx={{ minHeight: 0 }}>
      <Stack direction="row" alignItems="flex-start" spacing={1}>
        <MaterialSymbol icon={table.role === "boundary" ? "table_chart" : "table"} size={22} />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="subtitle1" dir="ltr" sx={{ fontWeight: 700, textAlign: "start", overflowWrap: "anywhere", lineHeight: 1.3 }}>
            {table.name}
          </Typography>
          <Typography variant="caption" dir="ltr" color="text.secondary" component="div" sx={{ overflowWrap: "anywhere", textAlign: "start" }}>
            {table.fqn}
          </Typography>
        </Box>
      </Stack>
      <Stack direction="row" sx={{ flexWrap: "wrap", gap: 0.5 }}>
        <Chip size="small" label={t(`dataModels.catalog.role.${table.role}`)} />
        <Chip size="small" variant="outlined" label={t("dataModels.catalog.columnsCount", { count: table.column_count })} />
      </Stack>
      {/* A wrapping tab row: every tab stays visible however narrow the panel. */}
      <Box role="tablist" aria-label={t("dataModels.catalog.inspector")} sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, pb: 0.75, borderBottom: 1, borderColor: "divider" }}>
        {TABS.map((k) => {
          const on = tab === k;
          return (
            <Button
              key={k}
              role="tab"
              aria-selected={on}
              size="small"
              variant={on ? "contained" : "text"}
              disableElevation
              color={on ? "primary" : "inherit"}
              onClick={() => setTab(k)}
              data-testid={`inspector-tab-${k}`}
              // One weight for every state: the row must not reflow when the selection moves.
              sx={{ textTransform: "none", minWidth: 0, px: 1, py: 0.25, fontWeight: 500 }}
              endIcon={
                k === "quality" && warnings > 0 ? (
                  <Box component="span" sx={{ color: on ? "inherit" : "warning.main", display: "flex" }}>
                    <MaterialSymbol icon="warning" size={14} />
                  </Box>
                ) : undefined
              }
            >
              {t(`dataModels.catalog.tab.${k}`)}
            </Button>
          );
        })}
      </Box>
      {tab === "overview" && (
        <Box>
          <Field label={t("dataModels.catalog.description")}>
            <NotRead>{t("dataModels.catalog.notReadYet")}</NotRead>
          </Field>
          <Field label={t("dataModels.catalog.source")}>
            <span dir="ltr">{graph.connection.name}</span> ({graph.connection.provider})
          </Field>
          <Field label={t("dataModels.catalog.schema")}>
            <span dir="ltr">{table.namespace}</span>
          </Field>
          <Field label={t("dataModels.catalog.tableType")}>{table.table_type ?? <NotRead>{t("dataModels.catalog.notReported")}</NotRead>}</Field>
          <Field label={t("dataModels.catalog.metadataVersion")}>
            {table.catalog_version ?? "—"}
            {table.catalog_updated_at ? ` · ${new Date(table.catalog_updated_at).toLocaleString()}` : ""}
          </Field>
          <Field label={t("dataModels.catalog.retrieved")}>{new Date(graph.fetched_at).toLocaleString()}</Field>
          <Field label={t("dataModels.catalog.role.label")}>{t(`dataModels.catalog.role.${table.role}`)}</Field>
          {table.source_link && (
            <Box sx={{ mt: 1 }}>
              <SourceLink href={table.source_link} />
            </Box>
          )}
        </Box>
      )}
      {tab === "columns" && (
        <Box sx={{ overflowX: "auto" }}>
          <Table size="small" stickyHeader data-testid="catalog-columns-table" sx={{ "& td, & th": { px: 0.75 } }}>
            <TableHead>
              <TableRow>
                <TableCell>{t("dataModels.catalog.keys")}</TableCell>
                <TableCell>{t("dataModels.catalog.column")}</TableCell>
                <TableCell>{t("dataModels.catalog.dataType")}</TableCell>
                <TableCell align="center">{t("dataModels.catalog.nullShort")}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {table.columns.map((c) => (
                <TableRow key={c.id} hover>
                  <TableCell sx={{ whiteSpace: "nowrap" }}>
                    <Stack direction="row" spacing={0.25}>
                      {columnBadges(table, c).map((b) => (
                        <KeyBadge key={b} kind={b} />
                      ))}
                    </Stack>
                  </TableCell>
                  <TableCell dir="ltr" sx={{ fontWeight: c.primary_key ? 700 : 400, overflowWrap: "anywhere", textAlign: "start" }}>
                    {c.name}
                  </TableCell>
                  <TableCell dir="ltr" sx={{ fontFamily: "monospace", fontSize: 12, overflowWrap: "anywhere", textAlign: "start" }}>
                    <Tooltip title={c.type_mapped ? "" : t("dataModels.catalog.typeUnmapped")}>
                      <span>
                        {c.native_type ?? t("dataModels.catalog.typeMissing")}
                        {!c.type_mapped && "*"}
                      </span>
                    </Tooltip>
                  </TableCell>
                  <TableCell align="center" title={nullText(c, t)}>
                    <NullMark c={c} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {table.role === "boundary" && (
            <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1 }}>
              {t("dataModels.catalog.boundaryHelp", { shown: table.columns.length, count: table.column_count })}
            </Typography>
          )}
        </Box>
      )}
      {tab === "relationships" && (
        <Box>
          <SectionTitle>
            {t("dataModels.catalog.outgoing")} ({outgoing.length})
          </SectionTitle>
          {relList(outgoing, "out")}
          <SectionTitle>
            {t("dataModels.catalog.incoming")} ({incoming.length})
          </SectionTitle>
          {relList(incoming, "in")}
          <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1 }}>
            {t("dataModels.catalog.incomingScopeNote")}
          </Typography>
          {table.foreign_keys_out_of_scope > 0 && (
            <Alert severity="info" icon={<MaterialSymbol icon="lock" size={20} />} sx={{ mt: 1 }}>
              {t("dataModels.catalog.outOfScopeFks", { count: table.foreign_keys_out_of_scope })}
            </Alert>
          )}
        </Box>
      )}
      {tab === "lineage" && <LineageTab table={table} connectionId={connectionId} schemaId={schemaId} />}
      {tab === "governance" && (
        <Box data-testid="catalog-governance">
          <Field label={t("dataModels.catalog.owners")}>
            <NotRead>{t("dataModels.catalog.notReadYet")}</NotRead>
          </Field>
          <Field label={t("dataModels.catalog.stewards")}>
            <NotRead>{t("dataModels.catalog.notReadYet")}</NotRead>
          </Field>
          <Field label={t("dataModels.catalog.classifications")}>
            <NotRead>{t("dataModels.catalog.notReadYet")}</NotRead>
          </Field>
          <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1 }}>
            {t("dataModels.catalog.governanceHelp")}
          </Typography>
          {table.source_link && (
            <Box sx={{ mt: 1 }}>
              <SourceLink href={table.source_link} />
            </Box>
          )}
        </Box>
      )}
      {tab === "quality" && (
        <Stack spacing={1} data-testid="catalog-table-quality">
          {quality.items.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              {t("dataModels.catalog.noTableFindings")}
            </Typography>
          ) : (
            quality.items.map((i) => (
              <Finding key={i.key} severity={i.severity}>
                {i.text}
              </Finding>
            ))
          )}
          <Divider />
          <Button size="small" onClick={() => onSelectTable(null)} startIcon={<MaterialSymbol icon="summarize" size={16} />} sx={{ alignSelf: "flex-start" }}>
            {t("dataModels.catalog.viewDiagramQuality")}
          </Button>
        </Stack>
      )}
    </Stack>
  );
}

export default function CatalogInspector({
  graph,
  tableId,
  relationshipId,
  connectionId,
  schemaId,
  selectedCount,
  onSelectTable,
  onSelectRelationship,
}: Props) {
  const { t } = useTranslation("diagrams");
  // The tab stays put while the person moves from table to table.
  const [tab, setTab] = useState<InspectorTab>("overview");
  const table = graph.tables.find((x) => x.id === tableId) ?? null;
  const rel = graph.relationships.find((r) => r.id === relationshipId) ?? null;
  const warnings = graph.findings.filter((f) => f.severity === "warning");
  const something = !!(table || rel);
  return (
    <Stack spacing={1.5} sx={{ p: 2 }} data-testid="catalog-inspector">
      {something && graph.findings.length > 0 && (
        <Alert
          severity={warnings.length ? "warning" : "info"}
          variant="outlined"
          data-testid="catalog-findings-banner"
          action={
            <Button color="inherit" size="small" onClick={() => onSelectTable(null)}>
              {t("dataModels.catalog.review")}
            </Button>
          }
          sx={{ py: 0, alignItems: "center" }}
        >
          {t("dataModels.catalog.findingsInDiagram", { count: graph.findings.length })}
        </Alert>
      )}
      {rel ? (
        <RelationshipView graph={graph} rel={rel} onSelectTable={(id) => onSelectTable(id)} />
      ) : table ? (
        <TableView
          graph={graph}
          tab={tab}
          setTab={setTab}
          table={table}
          connectionId={connectionId}
          schemaId={schemaId}
          onSelectRelationship={onSelectRelationship}
          onSelectTable={onSelectTable}
        />
      ) : (
        <DiagramSummary graph={graph} selectedCount={selectedCount} />
      )}
    </Stack>
  );
}
