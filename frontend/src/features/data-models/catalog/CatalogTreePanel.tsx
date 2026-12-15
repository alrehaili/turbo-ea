/**
 * The explorer's left panel: the catalog as a tree (service → database →
 * schema → Tables / Views), a search over the active schema, and the
 * selection the diagram is drawn from.
 *
 * Only the active schema's tables are listed, page by page from the server,
 * when its branch is opened. The selection is a map the parent owns, so a
 * search narrows the list without dropping a pick; "Show selected only" lists
 * the picks whatever the search. A table drawn in the open diagram carries a
 * diagram mark.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import Collapse from "@mui/material/Collapse";
import Divider from "@mui/material/Divider";
import FormControlLabel from "@mui/material/FormControlLabel";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import LinearProgress from "@mui/material/LinearProgress";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { api, ApiError } from "@/api/client";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import type { CatalogConnectionSummary, CatalogTablePage, CatalogTableRow } from "@/types";
import { TABLE_KINDS, breakable, groupRows, groupSchemas, type SelectedTable, type TableKind } from "./catalogTree";

const PAGE = 100;
const KIND_ICON: Record<TableKind, string> = { table: "table", view: "visibility", other: "help" };

interface Props {
  connection: CatalogConnectionSummary;
  activeSchemaId: string;
  onActivateSchema: (schemaId: string) => void;
  /** Picks per schema id. */
  selections: ReadonlyMap<string, ReadonlyMap<string, SelectedTable>>;
  /** Applies `update` to the schema's picks; an updater, so quick successive picks never drop one. */
  onSelectionChange: (schemaId: string, update: (prev: ReadonlyMap<string, SelectedTable>) => Map<string, SelectedTable>) => void;
  max: number;
  /** Source ids of the tables the open diagram draws. */
  diagramIds: ReadonlySet<string>;
  /** Tables the open diagram references that may join the selection. */
  referenced: SelectedTable[];
  includeParents: boolean;
  onIncludeParents: (value: boolean) => void;
  onOpen: () => void;
  openLabel: string;
  stale: boolean;
}

function Branch({
  depth,
  icon,
  label,
  open,
  onToggle,
  trailing,
  active,
  testId,
  children,
}: {
  depth: number;
  icon: string;
  label: ReactNode;
  open: boolean;
  onToggle: () => void;
  trailing?: ReactNode;
  active?: boolean;
  testId?: string;
  children?: ReactNode;
}) {
  return (
    <>
      <Box
        role="treeitem"
        aria-expanded={open}
        aria-selected={active ? true : undefined}
        tabIndex={0}
        data-testid={testId}
        onClick={onToggle}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onToggle();
          }
        }}
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 0.5,
          paddingInlineStart: indent(depth),
          paddingInlineEnd: "8px",
          py: 0.4,
          cursor: "pointer",
          borderRadius: 1,
          mx: 0.5,
          fontWeight: active ? 600 : 400,
          bgcolor: active ? "action.selected" : undefined,
          "&:hover": { bgcolor: "action.hover" },
          "&:focus-visible": { outline: 2, outlineColor: "primary.main", outlineOffset: -2 },
        }}
      >
        <MaterialSymbol icon={open ? "expand_more" : "chevron_right"} size={18} />
        <MaterialSymbol icon={icon} size={18} />
        <Typography variant="body2" noWrap dir="ltr" sx={{ flex: 1, minWidth: 0, fontWeight: "inherit", textAlign: "start" }}>
          {label}
        </Typography>
        {trailing}
      </Box>
      <Collapse in={open} unmountOnExit>
        <Box role="group">{children}</Box>
      </Collapse>
    </>
  );
}

/** A count with its icon; the full phrase is its accessible name and tooltip. */
function CountTag({ icon, value, label, strong, testId }: { icon: string; value: number; label: string; strong?: boolean; testId?: string }) {
  return (
    <Tooltip title={label}>
      <Box
        component="span"
        role="img"
        aria-label={label}
        data-testid={testId}
        sx={{
          display: "inline-flex",
          alignItems: "center",
          gap: 0.25,
          fontSize: 12,
          lineHeight: 1.4,
          fontVariantNumeric: "tabular-nums",
          color: strong ? "primary.main" : "text.secondary",
          fontWeight: strong ? 600 : 400,
        }}
      >
        <MaterialSymbol icon={icon} size={14} />
        {value}
      </Box>
    </Tooltip>
  );
}

/** Indentation per tree level: enough to read the nesting, not so much a long name loses its room. */
const indent = (depth: number) => `${4 + depth * 10}px`;

function TableLeaf({
  depth,
  row,
  name,
  checked,
  disabled,
  inDiagram,
  onToggle,
}: {
  depth: number;
  row?: CatalogTableRow;
  name: string;
  checked: boolean;
  disabled: boolean;
  inDiagram: boolean;
  onToggle: () => void;
}) {
  const { t, i18n } = useTranslation("diagrams");
  const tip = (
    <Box dir="ltr" sx={{ textAlign: "start" }}>
      <Box component="strong" sx={{ wordBreak: "break-all" }}>
        {name}
      </Box>
      {row?.fqn && row.fqn !== name && <Box sx={{ opacity: 0.85, wordBreak: "break-all" }}>{row.fqn}</Box>}
      {row && (
        <Box sx={{ opacity: 0.85 }} dir={i18n.dir()}>
          {t("dataModels.catalog.columnsCount", { count: row.column_count })} ·{" "}
          {t("dataModels.catalog.foreignKeysCount", { count: row.foreign_key_count })}
        </Box>
      )}
    </Box>
  );
  return (
    <Box
      role="treeitem"
      aria-selected={checked}
      aria-disabled={disabled || undefined}
      data-testid="catalog-table-row"
      data-table-id={row?.id}
      onClick={() => !disabled && onToggle()}
      sx={{
        display: "flex",
        alignItems: "flex-start",
        gap: 0.5,
        paddingInlineStart: indent(depth),
        paddingInlineEnd: "8px",
        mx: 0.5,
        borderRadius: 1,
        cursor: disabled ? "default" : "pointer",
        opacity: disabled ? 0.5 : 1,
        bgcolor: checked ? "action.selected" : undefined,
        // The selected rows keep a start-edge bar, so a pick stays visible in a long list.
        boxShadow: checked ? (theme) => `inset ${theme.direction === "rtl" ? -3 : 3}px 0 0 ${theme.palette.primary.main}` : undefined,
        "&:hover": { bgcolor: disabled ? undefined : checked ? "action.selected" : "action.hover" },
      }}
    >
      <Checkbox
        size="small"
        checked={checked}
        disabled={disabled}
        tabIndex={0}
        inputProps={{ "aria-label": name }}
        onClick={(e) => e.stopPropagation()}
        onChange={onToggle}
        sx={{ p: 0.5 }}
      />
      <Box sx={{ flex: 1, minWidth: 0, py: 0.5 }}>
        <Tooltip title={tip} enterDelay={400} placement={i18n.dir() === "rtl" ? "left" : "right"}>
          <Typography
            variant="body2"
            dir="ltr"
            data-testid="catalog-table-name"
            sx={{
              textAlign: "start",
              fontWeight: checked ? 600 : 400,
              lineHeight: 1.3,
              // Two lines before an ellipsis: names that share a long prefix stay apart.
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
              // Inside a word only when it has no other break that fits.
              overflowWrap: "break-word",
            }}
          >
            {breakable(name)}
          </Typography>
        </Tooltip>
        {row && (
          <Stack direction="row" spacing={1.25} sx={{ mt: 0.25 }} data-testid="catalog-row-counts">
            <CountTag
              icon="view_column"
              value={row.column_count}
              label={t("dataModels.catalog.columnsCount", { count: row.column_count })}
            />
            <CountTag
              icon="key"
              value={row.foreign_key_count}
              strong={row.foreign_key_count > 0}
              label={t("dataModels.catalog.foreignKeysCount", { count: row.foreign_key_count })}
            />
          </Stack>
        )}
      </Box>
      <Stack direction="row" spacing={0.25} sx={{ pt: 0.75, flexShrink: 0 }}>
        {row && !row.constraints_reported && (
          <Tooltip title={t("dataModels.catalog.constraintsNotReported")}>
            <Box component="span" sx={{ display: "flex", color: "info.main" }}>
              <MaterialSymbol icon="info" size={16} />
            </Box>
          </Tooltip>
        )}
        {inDiagram && (
          <Tooltip title={t("dataModels.catalog.inDiagram")}>
            <Box component="span" data-testid="in-diagram" aria-label={t("dataModels.catalog.inDiagram")} sx={{ display: "flex", color: "primary.main" }}>
              <MaterialSymbol icon="schema" size={16} />
            </Box>
          </Tooltip>
        )}
      </Stack>
    </Box>
  );
}

export default function CatalogTreePanel({
  connection,
  activeSchemaId,
  onActivateSchema,
  selections,
  onSelectionChange,
  max,
  diagramIds,
  referenced,
  includeParents,
  onIncludeParents,
  onOpen,
  openLabel,
  stale,
}: Props) {
  const { t } = useTranslation("diagrams");
  const [search, setSearch] = useState("");
  const [q, pending] = useDebouncedValue(search, 300);
  const [cursor, setCursor] = useState<string | null>(null);
  const [rows, setRows] = useState<CatalogTableRow[]>([]);
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [closed, setClosed] = useState<Set<string>>(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const qRef = useRef(q);
  qRef.current = q;

  const schema = connection.schemas.find((s) => s.id === activeSchemaId) ?? null;
  const chosen = selections.get(activeSchemaId) ?? new Map<string, SelectedTable>();
  const services = useMemo(() => groupSchemas(connection.schemas), [connection.schemas]);

  useEffect(() => {
    setCursor(null);
    setRows([]);
  }, [activeSchemaId, q]);

  const listPath = schema
    ? `/catalog/connections/${connection.id}/tables?schema=${schema.id}&limit=${PAGE}` +
      (q ? `&q=${encodeURIComponent(q)}` : "") +
      (cursor ? `&cursor=${encodeURIComponent(cursor)}` : "")
    : null;
  const page = useApiQuery<CatalogTablePage>(listPath, { keepPreviousData: false });
  useEffect(() => {
    if (!page.data) return;
    const items = page.data.items;
    setRows((prev) => (cursor ? [...prev, ...items.filter((i) => !prev.some((p) => p.id === i.id))] : items));
  }, [page.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const matching = page.data?.total ?? null;
  const schemaTotal = page.data?.schema_total ?? (q ? null : matching);
  const full = chosen.size >= max;

  const update = (fn: (prev: ReadonlyMap<string, SelectedTable>) => Map<string, SelectedTable>) =>
    onSelectionChange(activeSchemaId, fn);
  const toggle = (id: string, entry: SelectedTable) =>
    update((prev) => {
      const next = new Map(prev);
      if (next.has(id)) next.delete(id);
      else if (next.size < max) next.set(id, entry);
      return next;
    });

  const selectMatching = async () => {
    if (!schema) return;
    const asked = q;
    setBulkBusy(true);
    setBulkError(null);
    const found: SelectedTable[] = [];
    let after: string | null = null;
    try {
      do {
        const path: string =
          `/catalog/connections/${connection.id}/tables?schema=${schema.id}&limit=200` +
          (asked ? `&q=${encodeURIComponent(asked)}` : "") +
          (after ? `&cursor=${encodeURIComponent(after)}` : "");
        const res = await api.get<CatalogTablePage>(path);
        if (qRef.current !== asked) return; // the search moved on; drop the stale answer
        for (const r of res.items) found.push({ id: r.id, name: r.name, row: r });
        after = res.next_cursor;
      } while (after && found.length < max);
      update((prev) => {
        const next = new Map(prev);
        for (const f of found) {
          if (next.size >= max) break;
          if (!next.has(f.id)) next.set(f.id, f);
        }
        return next;
      });
    } catch (err) {
      setBulkError(err instanceof ApiError ? err.message : t("dataModels.catalog.loadFailed"));
    } finally {
      setBulkBusy(false);
    }
  };

  const addReferenced = () =>
    update((prev) => {
      const next = new Map(prev);
      for (const r of referenced) {
        if (next.size >= max) break;
        if (!next.has(r.id)) next.set(r.id, r);
      }
      return next;
    });
  const referencedNew = referenced.filter((r) => !chosen.has(r.id)).length;
  const matchingUnchosen = matching === null ? 0 : Math.max(0, matching - rows.filter((r) => chosen.has(r.id)).length);

  const isOpen = (key: string) => !closed.has(key);
  const flip = (key: string) =>
    setClosed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const listErr = page.error;

  const tableLeaves = (depth: number) => {
    if (selectedOnly) {
      const picks = [...chosen.values()].sort((a, b) => a.name.localeCompare(b.name));
      if (picks.length === 0)
        return (
          <Typography variant="body2" color="text.secondary" sx={{ px: 2, py: 1 }}>
            {t("dataModels.catalog.nothingSelected")}
          </Typography>
        );
      return picks.map((p) => (
        <TableLeaf
          key={p.id}
          depth={depth}
          row={p.row}
          name={p.name}
          checked
          disabled={false}
          inDiagram={diagramIds.has(p.id)}
          onToggle={() => toggle(p.id, p)}
        />
      ));
    }
    const groups = groupRows(rows);
    return (
      <>
        {TABLE_KINDS.filter((k) => k === "table" || groups[k].length > 0).map((kind) => (
          <Branch
            key={kind}
            depth={depth}
            icon={KIND_ICON[kind]}
            label={t(`dataModels.catalog.kind.${kind}`)}
            open={isOpen(`kind:${kind}`)}
            onToggle={() => flip(`kind:${kind}`)}
            trailing={
              <Typography variant="caption" color="text.secondary">
                {groups[kind].length}
                {page.data?.next_cursor ? "+" : ""}
              </Typography>
            }
          >
            {groups[kind].map((r) => (
              <TableLeaf
                key={r.id}
                depth={depth + 1}
                row={r}
                name={r.name}
                checked={chosen.has(r.id)}
                disabled={!chosen.has(r.id) && full}
                inDiagram={diagramIds.has(r.id)}
                onToggle={() => toggle(r.id, { id: r.id, name: r.name, row: r })}
              />
            ))}
          </Branch>
        ))}
        {page.data && rows.length === 0 && (
          <Typography variant="body2" color="text.secondary" sx={{ px: 2, py: 1 }} data-testid="catalog-no-match">
            {q ? t("dataModels.catalog.noTablesFor", { q }) : t("dataModels.catalog.noTables")}
          </Typography>
        )}
        {page.data?.next_cursor && (
          <Box sx={{ p: 1, textAlign: "center" }}>
            <Button size="small" onClick={() => setCursor(page.data!.next_cursor)}>
              {t("dataModels.catalog.loadMoreOf", { shown: rows.length, total: matching ?? rows.length })}
            </Button>
          </Box>
        )}
      </>
    );
  };

  return (
    <Box sx={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }} data-testid="catalog-panel">
      <Box sx={{ p: 1.5, pb: 1 }}>
        <TextField
          size="small"
          fullWidth
          label={t("dataModels.catalog.searchIn", { schema: schema?.name ?? "" })}
          placeholder={t("dataModels.catalog.searchHint")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <MaterialSymbol icon="search" size={18} />
                </InputAdornment>
              ),
              endAdornment: search ? (
                <InputAdornment position="end">
                  <IconButton size="small" aria-label={t("dataModels.catalog.clearSearch")} onClick={() => setSearch("")}>
                    <MaterialSymbol icon="close" size={16} />
                  </IconButton>
                </InputAdornment>
              ) : undefined,
            },
          }}
        />
        <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.75 }} data-testid="catalog-match-count">
          {matching === null
            ? " "
            : q
              ? schemaTotal !== null
                ? t("dataModels.catalog.matchingOf", { count: matching, total: schemaTotal })
                : t("dataModels.catalog.matching", { count: matching })
              : t("dataModels.catalog.tablesInSchema", { count: matching })}
        </Typography>
        <Stack direction="row" spacing={0.5} sx={{ mt: 0.5, flexWrap: "wrap", rowGap: 0.5 }}>
          <Tooltip
            title={
              matchingUnchosen > max - chosen.size
                ? t("dataModels.catalog.selectMatchingCapped", { max })
                : t("dataModels.catalog.selectMatchingHelp")
            }
          >
            <span>
              <Button
                size="small"
                variant="outlined"
                disabled={bulkBusy || full || !matching || matchingUnchosen === 0}
                onClick={() => void selectMatching()}
                startIcon={<MaterialSymbol icon="select_all" size={16} />}
                data-testid="catalog-select-matching"
              >
                {t(q ? "dataModels.catalog.selectMatching" : "dataModels.catalog.selectAll", {
                  count: Math.min(matchingUnchosen, max - chosen.size),
                })}
              </Button>
            </span>
          </Tooltip>
          {referenced.length > 0 && (
            <Tooltip title={t("dataModels.catalog.addReferencedHelp")}>
              <span>
                <Button
                  size="small"
                  variant="outlined"
                  disabled={referencedNew === 0 || full}
                  onClick={addReferenced}
                  startIcon={<MaterialSymbol icon="account_tree" size={16} />}
                  data-testid="catalog-add-referenced"
                >
                  {t("dataModels.catalog.addReferenced", { count: referencedNew })}
                </Button>
              </span>
            </Tooltip>
          )}
        </Stack>
        <FormControlLabel
          control={<Switch size="small" checked={selectedOnly} onChange={(e) => setSelectedOnly(e.target.checked)} />}
          label={<Typography variant="body2">{t("dataModels.catalog.selectedOnly")}</Typography>}
          // The switch's own padding is its inset: no negative margin past the panel's edge.
          sx={{ mt: 0.5, marginInlineStart: 0 }}
        />
      </Box>
      {(page.loading || pending || bulkBusy) && <LinearProgress />}
      {listErr && (
        <Alert severity="error" sx={{ mx: 1 }}>
          {listErr instanceof ApiError && listErr.status === 403
            ? t("dataModels.catalog.scopeDenied")
            : t("dataModels.catalog.loadFailed")}
        </Alert>
      )}
      {bulkError && (
        <Alert severity="error" sx={{ mx: 1 }} onClose={() => setBulkError(null)}>
          {bulkError}
        </Alert>
      )}
      <Divider />
      <Box role="tree" aria-label={t("dataModels.catalog.catalogTree")} sx={{ flex: 1, overflow: "auto", py: 0.5 }} data-testid="catalog-table-list">
        {/* The connection is named in the page header, so the tree starts at its services. */}
        {services.map((svc) => {
          const svcKey = `svc:${svc.service ?? ""}`;
          const databases = svc.databases.map((db) => {
            const dbKey = `${svcKey}/db:${db.database ?? ""}`;
            const depth = (svc.service ? 1 : 0) + (db.database ? 1 : 0);
            const schemas = db.schemas.map((s) => {
              const active = s.id === activeSchemaId;
              const picks = selections.get(s.id)?.size ?? 0;
              return (
                <Branch
                  key={s.id}
                  depth={depth}
                  icon="folder_data"
                  label={s.name}
                  active={active}
                  testId={`catalog-schema-${s.id}`}
                  open={active}
                  onToggle={() => !active && onActivateSchema(s.id)}
                  trailing={
                    picks > 0 ? (
                      <Chip size="small" color={active ? "primary" : "default"} label={picks} sx={{ height: 18, fontSize: 11 }} />
                    ) : undefined
                  }
                >
                  {active && tableLeaves(depth + 1)}
                </Branch>
              );
            });
            return db.database ? (
              <Branch
                key={dbKey}
                depth={svc.service ? 1 : 0}
                icon="database"
                label={db.database}
                open={isOpen(dbKey)}
                onToggle={() => flip(dbKey)}
              >
                {schemas}
              </Branch>
            ) : (
              schemas
            );
          });
          return svc.service ? (
            <Branch key={svcKey} depth={0} icon="dns" label={svc.service} open={isOpen(svcKey)} onToggle={() => flip(svcKey)}>
              {databases}
            </Branch>
          ) : (
            databases
          );
        })}
      </Box>
      <Divider />
      <Box sx={{ p: 1.5 }} data-testid="catalog-selection-footer">
        <Stack direction="row" alignItems="center" spacing={0.5}>
          <Tooltip title={t("dataModels.catalog.limitHelp", { max })}>
            <Typography variant="body2" sx={{ flex: 1, minWidth: 0 }} data-testid="catalog-selected-count">
              <Box component="span" sx={{ fontWeight: 600 }}>
                {t("dataModels.catalog.selectedCount", { count: chosen.size })}
              </Box>
              <Box component="span" sx={{ color: "text.secondary", mx: 0.75 }} aria-hidden>
                ·
              </Box>
              <Box component="span" sx={{ color: full ? "warning.main" : "text.secondary", whiteSpace: "nowrap" }} data-testid="catalog-limit">
                {full ? t("dataModels.catalog.limitReachedShort", { max }) : t("dataModels.catalog.limitShort", { max })}
              </Box>
            </Typography>
          </Tooltip>
          <Tooltip title={t("dataModels.catalog.clearSelection")}>
            <span>
              <IconButton
                size="small"
                aria-label={t("dataModels.catalog.clearSelection")}
                disabled={chosen.size === 0}
                onClick={() => update(() => new Map())}
                data-testid="catalog-clear"
              >
                <MaterialSymbol icon="deselect" size={18} />
              </IconButton>
            </span>
          </Tooltip>
        </Stack>
        <FormControlLabel
          control={<Switch size="small" checked={includeParents} onChange={(e) => onIncludeParents(e.target.checked)} />}
          label={<Typography variant="body2">{t("dataModels.catalog.includeParents")}</Typography>}
          sx={{ marginInlineStart: 0 }}
        />
        <Button
          fullWidth
          variant="contained"
          disabled={chosen.size === 0 || !stale}
          onClick={onOpen}
          // The one place the diagram is opened and updated; its label is also the diagram's status.
          startIcon={<MaterialSymbol icon={stale ? "schema" : "check_circle"} size={18} />}
          sx={{ mt: 0.5, whiteSpace: "nowrap" }}
          data-testid="catalog-open"
          data-state={stale ? "stale" : "current"}
        >
          {openLabel}
        </Button>
      </Box>
    </Box>
  );
}
