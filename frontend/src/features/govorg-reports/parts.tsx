/** What the GovOrg reports share: the page frame, a table that exports in full, and card links. */
import { type ReactNode, useMemo, useState } from "react";
import { Link as RouterLink } from "react-router";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import LinearProgress from "@mui/material/LinearProgress";
import Link from "@mui/material/Link";
import Paper from "@mui/material/Paper";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TablePagination from "@mui/material/TablePagination";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { ApiError } from "@/api/client";
import MetricCard from "@/features/reports/MetricCard";
import type { ExportSheet } from "@/features/reports/reportExport";
import ReportShell from "@/features/reports/ReportShell";
import { useApiQuery } from "@/hooks/useApiQuery";
import { isGovorg } from "@/lib/semantics";
import type { CardRef } from "./types";

/** A report's data with every card called by its name in the reader's language,
 *  so the tables, their search and the exported file all say the same. */
export function inReaderLanguage<T>(value: T, locale: string): T {
  if (Array.isArray(value)) return value.map((v) => inReaderLanguage(v, locale)) as T;
  if (value === null || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value)) out[key] = inReaderLanguage(v, locale);
  const name = (out.names as Record<string, string> | undefined)?.[locale];
  if (name && typeof out.name === "string") out.name = name;
  return out as T;
}

export interface Column<T> {
  label: string;
  /** The text of the cell: what search and export read. */
  text: (row: T) => string | number | null;
  /** What the cell shows; its text when absent. */
  cell?: (row: T) => ReactNode;
}

export const names = (cards: CardRef[]): string => cards.map((c) => c.name).join(", ");

export function CardLinks({ cards, empty = "—" }: { cards: (CardRef | null)[]; empty?: string }) {
  const shown = cards.filter((c): c is CardRef => c !== null);
  if (shown.length === 0) return <>{empty}</>;
  return (
    <>
      {shown.map((card, index) => (
        <Box component="span" key={card.id}>
          {index > 0 && ", "}
          <Link component={RouterLink} to={`/cards/${card.id}`} dir="auto">
            {card.name}
          </Link>
        </Box>
      ))}
    </>
  );
}

/** The error in the reader's language when the rule behind it has a text. */
export function useErrorText() {
  const { t } = useTranslation("reports");
  return (error: unknown): string => {
    const message = error instanceof Error ? error.message : String(error);
    const detail = error instanceof ApiError ? (error.detail as { code?: string } | null) : null;
    return detail?.code ? t(`govorg.error.${detail.code}`, { defaultValue: message }) : message;
  };
}

export function sheet<T>(name: string, columns: Column<T>[], rows: T[]): ExportSheet {
  return {
    name,
    columns: columns.map((c, i) => ({ key: `c${i}`, label: c.label })),
    rows: rows.map((row) => Object.fromEntries(columns.map((c, i) => [`c${i}`, c.text(row) ?? ""]))),
  };
}

const PAGE_SIZES = [25, 100];

export function ReportTable<T>({
  title,
  columns,
  rows,
  rowKey,
  empty,
  onRow,
}: {
  title?: string;
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  empty: string;
  onRow?: (row: T) => void;
}) {
  const { t } = useTranslation("reports");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(PAGE_SIZES[0]);
  const shown = useMemo(() => {
    const words = search.trim().toLowerCase();
    if (!words) return rows;
    return rows.filter((row) => columns.some((c) => String(c.text(row) ?? "").toLowerCase().includes(words)));
  }, [rows, columns, search]);
  const last = size < 0 ? 0 : Math.max(0, Math.ceil(shown.length / size) - 1);
  const at = Math.min(page, last);
  const visible = size < 0 ? shown : shown.slice(at * size, (at + 1) * size);

  return (
    <Paper variant="outlined" sx={{ mb: 3 }}>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, p: 1.5, alignItems: "center" }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 600, flex: 1 }}>
          {title}
        </Typography>
        {rows.length > 10 && (
          <TextField
            size="small"
            type="search"
            label={t("govorg.table.search")}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
          />
        )}
      </Box>
      <Box sx={{ overflowX: "auto" }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              {columns.map((c) => (
                <TableCell key={c.label} sx={{ fontWeight: 600 }}>
                  {c.label}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {visible.length === 0 && (
              <TableRow>
                <TableCell colSpan={columns.length} align="center" sx={{ py: 4, color: "text.secondary" }}>
                  {rows.length === 0 ? empty : t("govorg.table.noMatch")}
                </TableCell>
              </TableRow>
            )}
            {visible.map((row) => (
              <TableRow
                key={rowKey(row)}
                hover
                onClick={onRow && (() => onRow(row))}
                sx={onRow && { cursor: "pointer" }}
              >
                {columns.map((c) => (
                  <TableCell key={c.label} sx={{ verticalAlign: "top" }}>
                    {c.cell ? c.cell(row) : (c.text(row) ?? "—")}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
      {shown.length > PAGE_SIZES[0] && (
        <TablePagination
          component="div"
          count={shown.length}
          page={at}
          rowsPerPage={size}
          rowsPerPageOptions={[...PAGE_SIZES, { value: -1, label: t("govorg.table.all") }]}
          labelRowsPerPage={t("govorg.table.perPage")}
          onPageChange={(_, next) => setPage(next)}
          onRowsPerPageChange={(e) => {
            setSize(Number(e.target.value));
            setPage(0);
          }}
        />
      )}
    </Paper>
  );
}

export interface Metric {
  label: string;
  value: ReactNode;
  help?: string;
}
export function Metrics({ items }: { items: Metric[] }) {
  return (
    <Box sx={{ display: "flex", gap: 2, flexWrap: "wrap", mb: 3 }}>
      {items.map((m) => (
        <MetricCard key={m.label} label={m.label} value={m.value} subtitle={m.help} />
      ))}
    </Box>
  );
}

/** The figures of a breakdown, each of which narrows the table below it to its rows. */
export function FilterChips<K extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { key: K; label: string; count: number }[];
  value: K | null;
  onChange: (key: K | null) => void;
}) {
  return (
    <Box role="group" aria-label={label} sx={{ display: "flex", flexWrap: "wrap", gap: 1, mb: 2 }}>
      {options.map((o) => (
        <Chip
          key={o.key}
          size="small"
          clickable
          aria-pressed={value === o.key}
          label={`${o.label}: ${o.count}`}
          color={value === o.key ? "primary" : "default"}
          variant={value === o.key ? "filled" : "outlined"}
          onClick={() => onChange(value === o.key ? null : o.key)}
        />
      ))}
    </Box>
  );
}

/** Says that a figure rests on a rule the organization has not approved yet. */
export function ProposedRule({ ratified, children }: { ratified: boolean; children: ReactNode }) {
  const { t } = useTranslation("reports");
  if (ratified) return null;
  return (
    <Alert severity="info" sx={{ mb: 2 }}>
      <strong>{t("govorg.rule.proposed")}</strong> {children}
    </Alert>
  );
}

export const pct = (value: number | null): string => (value === null ? "—" : `${value}%`);

/** A part of a whole in percent; nothing to divide by is unknown, not zero. */
export const share = (part: number, total: number): number | null =>
  total === 0 ? null : Math.round((1000 * part) / total) / 10;

/** How much of a population was assessed at all, shown beside every percentage
 *  that leaves the unknown ones out (GD-34). */
export function assessmentCoverage(t: TFunction<"reports">, assessed: number, total: number): Metric {
  return {
    label: t("govorg.assessmentCoverage"),
    value: total === 0 ? t("govorg.notAssessed") : pct(share(assessed, total)),
    help: t("govorg.ofTotal", { part: assessed, total }),
  };
}

/** Loads one report and frames it. On another metamodel nothing is asked for. */
export function GovorgReport<T extends { restricted?: boolean }>({
  title,
  icon,
  help,
  path,
  refetchKey,
  toolbar,
  sheets,
  embedded = false,
  children,
}: {
  title: string;
  icon: string;
  help: string;
  /** `null` until the reader has chosen what to report on. */
  path: string | null;
  refetchKey?: number;
  /** A function where the toolbar names what the report is about. */
  toolbar?: ReactNode | ((data: T | null) => ReactNode);
  sheets?: (data: T) => ExportSheet[];
  /** Inside another report's page, which has its own title and exports. */
  embedded?: boolean;
  children: (data: T) => ReactNode;
}) {
  const { t, i18n } = useTranslation("reports");
  const errorText = useErrorText();
  const { data: raw, loading, error } = useApiQuery<T>(isGovorg() ? path : null, { refetchKey });
  const data = useMemo(() => inReaderLanguage(raw, i18n.language), [raw, i18n.language]);
  const body = (
    <>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2, maxWidth: 900 }}>
        {help}
      </Typography>
      {!isGovorg() && <Alert severity="info">{t("govorg.notThisMetamodel")}</Alert>}
      {loading && <LinearProgress sx={{ mb: 2 }} />}
      {error && <Alert severity="error">{errorText(error)}</Alert>}
      {data?.restricted && (
        <Alert severity="info" sx={{ mb: 2 }}>
          {t("govorg.restricted")}
        </Alert>
      )}
      {data && !error && children(data)}
    </>
  );
  if (embedded) return <Box>{body}</Box>;
  return (
    <ReportShell
      title={title}
      icon={icon}
      toolbar={typeof toolbar === "function" ? toolbar(data ?? null) : toolbar}
      hasTableToggle={false}
      maxWidth={1500}
      disableExport={!data || !sheets}
      exportFormats={["xlsx"]}
      buildExportData={data && sheets ? () => ({ title, sheets: sheets(data) }) : undefined}
    >
      {body}
    </ReportShell>
  );
}

export function StatusChip({
  label,
  tone = "default",
}: {
  label: string;
  tone?: "default" | "success" | "warning" | "error" | "info";
}) {
  return <Chip size="small" label={label} color={tone} variant={tone === "default" ? "outlined" : "filled"} />;
}
