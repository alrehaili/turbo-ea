/** What importing a workbook changes or changed, and everything wrong with it. */
import { type ReactNode, useMemo } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import type { WorkbookResult } from "@/types";
import { changeText, groupIssues, type IssueGroup, issueText } from "./govorgWorkbook";

/** Row numbers named beside one problem. */
const ROWS_NAMED = 10;

/** Rows of a list shown on screen; the counts cover all of them. */
const SHOWN = 200;

interface Props {
  result: WorkbookResult;
  fileName: string;
  lang: "en" | "ar";
  /** Names the file of a row, when several are imported together. */
  fileLabel?: (file: string) => string;
  /** What can be decided about a problem, beside its text. */
  decide?: (group: IssueGroup) => ReactNode;
}

export default function WorkbookOutcome({ result, fileName, lang, fileLabel, decide }: Props) {
  const { t } = useTranslation(["inventory", "common"]);
  const nothing = result.created + result.updated === 0;
  const summary = result.applied
    ? "workbook.summary.applied"
    : result.errors > 0
      ? "workbook.summary.errors"
      : nothing
        ? "workbook.summary.nothing"
        : "workbook.summary.ready";
  const groups = useMemo(() => groupIssues(result.issues), [result.issues]);
  const downloadIssues = async () => {
    const column = (key: string) => t(`workbook.column.${key}`);
    const { exportReportToXlsx } = await import("@/features/reports/reportExport");
    await exportReportToXlsx({
      title: t("workbook.issuesFile"),
      filterSummary: [],
      chartNode: null,
      sheets: [
        {
          name: t("workbook.issues"),
          columns: ["level", ...(fileLabel ? ["file"] : []), "sheet", "row", "column", "problem"].map((key) => ({ key, label: column(key) })),
          rows: result.issues.map((issue) => ({
            level: t(issue.level === "error" ? "workbook.error" : "workbook.warning"),
            ...(fileLabel ? { file: fileLabel(issue.file ?? "") } : {}),
            sheet: issue.sheet,
            row: issue.row ?? "",
            column: issue.column?.[lang] ?? "",
            problem: issueText(issue),
          })),
        },
      ],
    });
  };
  const severity = result.applied ? "success" : result.errors > 0 ? "error" : "info";
  return (
    <>
      <Alert severity={severity}>{t(summary, { file: fileName, count: result.errors })}</Alert>
      {result.sheets.length > 0 && (
        <TableContainer sx={{ flexShrink: 0, maxHeight: 260 }}>
          <Table size="small" aria-label={t("workbook.sheets")}>
            <TableHead>
              <TableRow>
                <TableCell>{t("workbook.column.sheet")}</TableCell>
                <TableCell align="right">{t("workbook.column.created")}</TableCell>
                <TableCell align="right">{t("workbook.column.updated")}</TableCell>
                <TableCell align="right">{t("workbook.column.unchanged")}</TableCell>
                <TableCell align="right">{t("workbook.column.errors")}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {result.sheets.map((s) => (
                <TableRow key={s.sheet}>
                  <TableCell>{s.sheet}</TableCell>
                  <TableCell align="right">{s.created}</TableCell>
                  <TableCell align="right">{s.updated}</TableCell>
                  <TableCell align="right">{s.unchanged}</TableCell>
                  <TableCell align="right" sx={s.errors > 0 ? { fontWeight: 700 } : undefined}>
                    {s.errors}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
      {result.issues.length > 0 && (
        <Box>
          <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 1, mb: 0.5 }}>
            <Typography variant="subtitle2" sx={{ flex: 1 }}>
              {t("workbook.issues")}
            </Typography>
            <Button
              size="small"
              startIcon={<MaterialSymbol icon="download" size={18} />}
              onClick={() => void downloadIssues()}
            >
              {t("workbook.downloadIssues")}
            </Button>
          </Box>
          {groups.length < result.issues.length && (
            <Typography variant="caption" color="text.secondary" component="p" sx={{ mb: 0.5 }}>
              {t("workbook.issuesGrouped")}
            </Typography>
          )}
          <TableContainer sx={{ maxHeight: 320 }}>
            <Table size="small" stickyHeader aria-label={t("workbook.issues")}>
              <TableHead>
                <TableRow>
                  <TableCell />
                  {fileLabel && <TableCell>{t("workbook.column.file")}</TableCell>}
                  <TableCell>{t("workbook.column.sheet")}</TableCell>
                  <TableCell>{t("workbook.column.row")}</TableCell>
                  <TableCell>{t("workbook.column.column")}</TableCell>
                  <TableCell>{t("workbook.column.problem")}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {groups.slice(0, SHOWN).map((group, i) => {
                  const { issue, rows, text } = group;
                  return (
                  <TableRow key={i}>
                    <TableCell>
                      {t(issue.level === "error" ? "workbook.error" : "workbook.warning")}
                    </TableCell>
                    {fileLabel && (
                      <TableCell>
                        <bdi>{fileLabel(issue.file ?? "")}</bdi>
                      </TableCell>
                    )}
                    <TableCell>{issue.sheet}</TableCell>
                    <TableCell>
                      {rows.slice(0, ROWS_NAMED).join(", ")}
                      {rows.length > ROWS_NAMED &&
                        ` ${t("workbook.moreRows", { count: rows.length - ROWS_NAMED })}`}
                    </TableCell>
                    <TableCell>{issue.column?.[lang]}</TableCell>
                    <TableCell sx={{ overflowWrap: "anywhere" }}>
                      {text}
                      {decide?.(group)}
                    </TableCell>
                  </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
          <More total={groups.length} />
        </Box>
      )}
      {result.changes.length > 0 && (
        <Box>
          <Typography variant="subtitle2" gutterBottom>
            {t(result.applied ? "workbook.changesMade" : "workbook.changes")}
          </Typography>
          <TableContainer sx={{ maxHeight: 360 }}>
            <Table size="small" stickyHeader aria-label={t("workbook.changes")}>
              <TableHead>
                <TableRow>
                  {fileLabel && <TableCell>{t("workbook.column.file")}</TableCell>}
                  <TableCell>{t("workbook.column.sheet")}</TableCell>
                  <TableCell>{t("workbook.column.row")}</TableCell>
                  <TableCell>{t("workbook.column.name")}</TableCell>
                  <TableCell>{t("workbook.column.action")}</TableCell>
                  <TableCell>{t("workbook.column.values")}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {result.changes.slice(0, SHOWN).map((change) => (
                  <TableRow key={`${change.file ?? ""}:${change.sheet}:${change.row}`}>
                    {fileLabel && (
                      <TableCell>
                        <bdi>{fileLabel(change.file ?? "")}</bdi>
                      </TableCell>
                    )}
                    <TableCell>{change.sheet}</TableCell>
                    <TableCell>{change.row}</TableCell>
                    <TableCell>{change.name}</TableCell>
                    <TableCell>{t(`workbook.action.${change.action}`)}</TableCell>
                    <TableCell sx={{ overflowWrap: "anywhere" }}>
                      {change.fields.map((field, i) => (
                        <Typography key={i} variant="body2">
                          {changeText(field, change.action, lang)}
                        </Typography>
                      ))}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
          <More total={result.created + result.updated} />
        </Box>
      )}
    </>
  );
}

function More({ total }: { total: number }) {
  const { t } = useTranslation("inventory");
  if (total <= SHOWN) return null;
  return (
    <Typography variant="caption" color="text.secondary">
      {t("workbook.shown", { shown: SHOWN, total })}
    </Typography>
  );
}
