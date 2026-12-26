/**
 * Application-Data CRUD Matrix: applications in rows, data in columns.
 *
 * Each operation is Yes, No or Unknown. Yes and No are only what somebody
 * recorded on the relationship; a relationship type that is defined as creating
 * the data says Yes to Create. Everything else is Unknown, an empty value
 * included: a general "uses" says neither read nor write.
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
export type Answer = "yes" | "no" | "unknown";
export type Answers = Record<Operation, Answer>;
/** operation → [GovOrg: Yes, No or Unknown; standard metamodel: a checkbox] */
const FIELDS: Record<Operation, readonly [string, string]> = {
  create: ["createsData", "crudCreate"],
  read: ["readsData", "crudRead"],
  update: ["updatesData", "crudUpdate"],
  delete: ["deletesData", "crudDelete"],
};

/** What one relationship records about one operation. */
export function recordedAnswer(op: Operation, attributes: Relation["attributes"]): Answer {
  for (const field of FIELDS[op]) {
    const value = attributes?.[field];
    if (value === "yes" || value === true) return "yes";
    if (value === "no" || value === false) return "no";
  }
  return "unknown";
}

interface End {
  id: string;
  name: string;
}
export interface MatrixCell {
  answers: Answers;
  /** Relationship types behind the cell; reversed when they start at the data. */
  relations: Map<string, boolean>;
}
export interface CrudMatrix {
  applications: End[];
  data: End[];
  cells: Map<string, MatrixCell>;
}
/** False when nothing recorded says what the application does with the data. */
export const isKnown = (cell: MatrixCell) => OPERATIONS.some((op) => cell.answers[op] !== "unknown");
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
    const cell: MatrixCell = cells.get(key) ?? {
      answers: { create: "unknown", read: "unknown", update: "unknown", delete: "unknown" },
      relations: new Map(),
    };
    cell.relations.set(r.type, reversed);
    for (const op of OPERATIONS) {
      const defined = op === "create" && creates.includes(r.type);
      const answer = defined ? "yes" : recordedAnswer(op, r.attributes);
      // Several relationships of one pair: one that does it is enough.
      if (answer === "yes" || cell.answers[op] === "unknown") cell.answers[op] = answer;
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
      rt.attributes_schema?.some((f) => Object.values(FIELDS).some((keys) => keys.includes(f.key))),
  );

const MARK: Record<Answer, string> = { yes: "", no: " ✕", unknown: "?" };
/** Yes is filled, No carries a cross, Unknown a question mark: never colour alone. */
function OperationChip({ letter, answer, title }: { letter: string; answer: Answer; title?: string }) {
  return (
    <Chip
      size="small"
      label={`${letter}${MARK[answer]}`}
      title={title}
      aria-label={title}
      color={answer === "yes" ? "primary" : "default"}
      variant={answer === "yes" ? "filled" : "outlined"}
      sx={{
        mx: 0.25,
        ...(answer === "unknown" && { borderStyle: "dashed", color: "text.secondary" }),
      }}
    />
  );
}

export default function ApplicationDataCrudMatrix() {
  const { t } = useTranslation("reports");
  const { relationTypes } = useMetamodel();
  const relationLabel = useRelationLabel();
  const { data, loading, error } = useApiQuery<Relation[]>(
    `/relations?types=${applicationDataLinks().all.join(",")}`,
  );
  const matrix = useMemo(() => buildCrudMatrix(data ?? []), [data]);
  const cells = [...matrix.cells.values()];

  const answerText = (cell: MatrixCell, op: Operation) =>
    `${t(`appDataCrud.op.${op}`)}: ${t(`appDataCrud.answer.${cell.answers[op]}`)}`;
  const count = (op: Operation, answer: Answer) => cells.filter((c) => c.answers[op] === answer).length;
  const recorded = (cell: MatrixCell) =>
    [...cell.relations]
      .map(([key, reversed]) => {
        const type = relationTypes.find((rt) => rt.key === key);
        return type ? relationLabel(type, reversed) : key;
      })
      .join(", ");
  /** What a cell says in the export. */
  const said = (cell: MatrixCell | undefined): string => {
    if (!cell) return "";
    return isKnown(cell) ? OPERATIONS.map((op) => answerText(cell, op)).join("; ") : `? ${recorded(cell)}`;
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
                value={count(op, "yes")}
                subtitle={t("appDataCrud.otherAnswers", { no: count(op, "no"), unknown: count(op, "unknown") })}
              />
            ))}
            <MetricCard
              label={t("appDataCrud.unknown")}
              value={cells.filter((c) => !isKnown(c)).length}
              subtitle={t("appDataCrud.unknownHelp")}
            />
          </Box>
          <Box sx={{ display: "flex", gap: 2, flexWrap: "wrap", alignItems: "center", mb: 1 }}>
            {(["yes", "no", "unknown"] as const).map((answer) => (
              <Box key={answer} sx={{ display: "flex", gap: 0.5, alignItems: "center" }}>
                <OperationChip letter={t("appDataCrud.letter.create")} answer={answer} />
                <Typography variant="caption">{t(`appDataCrud.answer.${answer}`)}</Typography>
              </Box>
            ))}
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
                          {cell && isKnown(cell)
                            ? OPERATIONS.map((op) => (
                                <OperationChip
                                  key={op}
                                  letter={t(`appDataCrud.letter.${op}`)}
                                  answer={cell.answers[op]}
                                  title={answerText(cell, op)}
                                />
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
