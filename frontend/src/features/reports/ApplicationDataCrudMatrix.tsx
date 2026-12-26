/**
 * Application-Data CRUD Matrix: applications in rows, data in columns.
 *
 * A letter stands only for an operation somebody recorded: a flag on the
 * relationship, or a relationship type that is defined as creating the data. A
 * general "uses" says neither read nor write, so its cell says which
 * relationship is recorded and that the operation is not.
 */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router";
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
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useRelationLabel } from "@/hooks/useResolveLabel";
import { isRelationInEffect } from "@/lib/relationLifecycle";
import { applicationDataLinks } from "@/lib/semantics";
import type { Relation, RelationType } from "@/types";
import MetricCard from "./MetricCard";
import ReportShell from "./ReportShell";

export const OPERATIONS = ["create", "read", "update", "delete"] as const;
export type Operation = (typeof OPERATIONS)[number];
const FLAG: Record<Operation, string> = {
  create: "crudCreate",
  read: "crudRead",
  update: "crudUpdate",
  delete: "crudDelete",
};

interface End {
  id: string;
  name: string;
}
export interface MatrixCell {
  operations: Set<Operation>;
  /** False when nothing recorded says what the application does with the data. */
  known: boolean;
  /** Relationship types behind the cell; reversed when they start at the data. */
  relations: Map<string, boolean>;
}
export interface CrudMatrix {
  applications: End[];
  data: End[];
  cells: Map<string, MatrixCell>;
}
export const cellKey = (application: string, data: string) => `${application}|${data}`;

/** One cell for each application and data entity that a relationship links today. */
export function buildCrudMatrix(relations: Relation[]): CrudMatrix {
  const { all, creates } = applicationDataLinks();
  const applications = new Map<string, End>();
  const data = new Map<string, End>();
  const cells = new Map<string, MatrixCell>();
  for (const r of relations) {
    if (!all.includes(r.type) || !r.source || !r.target || !isRelationInEffect(r.lifecycle)) continue;
    const reversed = r.source.type !== "Application";
    const [application, entity] = reversed ? [r.target, r.source] : [r.source, r.target];
    if (application.type !== "Application") continue;
    applications.set(application.id, application);
    data.set(entity.id, entity);
    const key = cellKey(application.id, entity.id);
    const cell = cells.get(key) ?? { operations: new Set(), known: false, relations: new Map() };
    cell.relations.set(r.type, reversed);
    for (const op of OPERATIONS) {
      const flag = r.attributes?.[FLAG[op]];
      if (typeof flag === "boolean") cell.known = true;
      if (flag === true) cell.operations.add(op);
    }
    if (creates.includes(r.type)) {
      cell.known = true;
      cell.operations.add("create");
    }
    cells.set(key, cell);
  }
  const sorted = (ends: Map<string, End>) => [...ends.values()].sort((a, b) => a.name.localeCompare(b.name));
  return { applications: sorted(applications), data: sorted(data), cells };
}

/** Whether a relationship of this metamodel can say what is done with the data. */
export const recordsOperations = (types: RelationType[]): boolean =>
  types.some(
    (rt) =>
      applicationDataLinks().all.includes(rt.key) &&
      rt.attributes_schema?.some((f) => Object.values(FLAG).includes(f.key)),
  );

export default function ApplicationDataCrudMatrix() {
  const { t } = useTranslation("reports");
  const { relationTypes } = useMetamodel();
  const relationLabel = useRelationLabel();
  const { data, loading, error } = useApiQuery<Relation[]>(
    `/relations?types=${applicationDataLinks().all.join(",")}`,
  );
  const matrix = useMemo(() => buildCrudMatrix(data ?? []), [data]);
  const cells = [...matrix.cells.values()];

  const letters = (cell: MatrixCell) =>
    OPERATIONS.filter((op) => cell.operations.has(op)).map((op) => t(`appDataCrud.letter.${op}`));
  const recorded = (cell: MatrixCell) =>
    [...cell.relations]
      .map(([key, reversed]) => {
        const type = relationTypes.find((rt) => rt.key === key);
        return type ? relationLabel(type, reversed) : key;
      })
      .join(", ");
  /** What a cell says, on screen and in the export. */
  const said = (cell: MatrixCell | undefined): string => {
    if (!cell) return "";
    if (!cell.known) return `? ${recorded(cell)}`;
    return letters(cell).join(" ") || t("appDataCrud.noOperation");
  };

  const title = t("appDataCrud.title");
  return (
    <ReportShell
      title={title}
      icon="grid_3x3"
      hasTableToggle={false}
      maxWidth={1500}
      disableExport={cells.length === 0}
      exportFormats={["xlsx"]}
      buildExportData={() => ({
        title,
        sheets: [
          {
            name: title,
            columns: [
              { key: "application", label: t("appDataCrud.col.application") },
              ...matrix.data.map((d) => ({ key: d.id, label: d.name })),
            ],
            rows: matrix.applications.map((a) => ({
              application: a.name,
              ...Object.fromEntries(matrix.data.map((d) => [d.id, said(matrix.cells.get(cellKey(a.id, d.id)))])),
            })),
          },
        ],
      })}
    >
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2, maxWidth: 900 }}>
        {t("appDataCrud.subtitle")}
      </Typography>
      {loading && <LinearProgress sx={{ mb: 2 }} />}
      {error && <Alert severity="error">{error.message}</Alert>}
      {data && cells.length === 0 && <Alert severity="info">{t("appDataCrud.empty")}</Alert>}
      {cells.length > 0 && (
        <>
          {!recordsOperations(relationTypes) && (
            <Alert severity="info" sx={{ mb: 2 }}>
              {t("appDataCrud.notInMetamodel")}
            </Alert>
          )}
          <Box sx={{ display: "flex", gap: 2, flexWrap: "wrap", mb: 3 }}>
            <MetricCard label={t("appDataCrud.pairs")} value={cells.length} />
            {OPERATIONS.map((op) => (
              <MetricCard
                key={op}
                label={t(`appDataCrud.op.${op}`)}
                value={cells.filter((c) => c.operations.has(op)).length}
              />
            ))}
            <MetricCard
              label={t("appDataCrud.unknown")}
              value={cells.filter((c) => !c.known).length}
              subtitle={t("appDataCrud.unknownHelp")}
            />
          </Box>
          <Paper variant="outlined" sx={{ overflow: "auto", maxHeight: "70vh" }}>
            <Table size="small" stickyHeader>
              <TableHead>
                <TableRow>
                  <TableCell sx={{ fontWeight: 700 }}>{t("appDataCrud.col.application")}</TableCell>
                  {matrix.data.map((d) => (
                    <TableCell key={d.id} align="center" sx={{ fontWeight: 700, minWidth: 120 }}>
                      <Link component={RouterLink} to={`/cards/${d.id}`} underline="hover" dir="auto">
                        {d.name}
                      </Link>
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {matrix.applications.map((a) => (
                  <TableRow key={a.id} hover>
                    <TableCell component="th" scope="row">
                      <Link component={RouterLink} to={`/cards/${a.id}`} underline="hover" dir="auto">
                        {a.name}
                      </Link>
                    </TableCell>
                    {matrix.data.map((d) => {
                      const cell = matrix.cells.get(cellKey(a.id, d.id));
                      return (
                        <TableCell key={d.id} align="center" title={cell && recorded(cell)}>
                          {cell?.known && cell.operations.size > 0
                            ? letters(cell).map((letter) => (
                                <Chip key={letter} size="small" color="primary" label={letter} sx={{ mx: 0.25 }} />
                              ))
                            : cell && (
                                <Typography variant="caption" color="text.secondary">
                                  {said(cell)}
                                </Typography>
                              )}
                        </TableCell>
                      );
                    })}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Paper>
        </>
      )}
    </ReportShell>
  );
}
