/**
 * The GovOrg Excel workbook: download it, or import a filled one. An import
 * always shows its changes first, and is refused while the workbook has an
 * error (`backend/app/services/govorg_workbook`).
 */
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { ApiError, api } from "@/api/client";
import MaterialSymbol from "@/components/MaterialSymbol";
import { saveBlob } from "@/lib/fileDownload";
import type { WorkbookResult } from "@/types";
import CollectorPicker from "./CollectorPicker";
import { changeText, collectorFileName, groupIssues, issueText, workbookLanguage } from "./govorgWorkbook";
import { useCollectorDomains } from "./useCollectorDomains";

/** Row numbers named beside one problem. */
const ROWS_NAMED = 10;

/** Rows of a list shown on screen; the counts cover all of them. */
const SHOWN = 200;

interface Props {
  open: boolean;
  onClose: () => void;
  /** Called after an import has written something. */
  onImported: () => void;
  canExport: boolean;
}

type Busy = "export" | "template" | "preview" | "import";

export default function GovorgWorkbookDialog({ open, onClose, onImported, canExport }: Props) {
  const { t, i18n } = useTranslation(["inventory", "common"]);
  const lang = workbookLanguage(i18n.language);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<WorkbookResult | null>(null);
  const [outdated, setOutdated] = useState(false);
  const domains = useCollectorDomains();
  const [chosen, setChosen] = useState<string[]>([]);

  const attempt = async (what: Busy, work: () => Promise<void>) => {
    setBusy(what);
    setError(null);
    try {
      await work();
    } catch (e) {
      const code = e instanceof ApiError ? (e.detail as { code?: string } | null)?.code : undefined;
      const known = code && i18n.exists(`inventory:workbook.file.${code}`);
      setError(
        known
          ? t(`workbook.file.${code}`)
          : e instanceof Error
            ? e.message
            : t("common:errors.generic"),
      );
    } finally {
      setBusy(null);
    }
  };

  const download = (blank: boolean) =>
    attempt(blank ? "template" : "export", async () => {
      const types = chosen.map((key) => `&types=${encodeURIComponent(key)}`).join("");
      const res = await api.getRaw(`/govorg-workbook/export?lang=${lang}&blank=${blank}${types}`);
      const name = /filename="?([^"]+)"?/.exec(res.headers.get("Content-Disposition") ?? "");
      saveBlob(
        await res.blob(),
        collectorFileName(name?.[1] ?? "govorg_workbook.xlsx", domains, chosen),
      );
    });

  const preview = (chosen: File) =>
    attempt("preview", async () => {
      setFile(chosen);
      setResult(null);
      setOutdated(false);
      setResult(
        await api.upload<WorkbookResult>("/govorg-workbook/preview", chosen, "file", { lang }),
      );
    });

  const apply = () =>
    attempt("import", async () => {
      if (!file || !result) return;
      const done = await api.upload<WorkbookResult>("/govorg-workbook/import", file, "file", {
        lang,
        digest: result.digest,
      });
      setResult(done);
      setOutdated(!done.applied);
      if (done.applied) onImported();
    });

  const total = result ? result.created + result.updated : 0;
  const ready = !!result && !result.applied && result.errors === 0 && total > 0;

  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} maxWidth="lg" fullWidth>
      <DialogTitle>{t("workbook.title")}</DialogTitle>
      <DialogContent dividers sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <Typography variant="body2" color="text.secondary">
          {t("workbook.intro")}
        </Typography>
        {canExport && (
          <CollectorPicker
            domains={domains}
            chosen={chosen}
            onChange={setChosen}
            disabled={busy !== null}
          />
        )}
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
          {canExport && (
            <>
              <Button
                variant="outlined"
                startIcon={<MaterialSymbol icon="download" size={18} />}
                disabled={busy !== null}
                onClick={() => void download(false)}
              >
                {t("workbook.download")}
              </Button>
              <Button
                variant="outlined"
                startIcon={<MaterialSymbol icon="draft" size={18} />}
                disabled={busy !== null}
                onClick={() => void download(true)}
              >
                {t("workbook.downloadBlank")}
              </Button>
            </>
          )}
          <Button
            variant={result ? "outlined" : "contained"}
            startIcon={<MaterialSymbol icon="upload_file" size={18} />}
            disabled={busy !== null}
            onClick={() => input.current?.click()}
          >
            {t(result ? "workbook.chooseAgain" : "workbook.choose")}
          </Button>
          <input
            ref={input}
            type="file"
            accept=".xlsx"
            hidden
            aria-label={t("workbook.choose")}
            onChange={(e) => {
              const chosen = e.target.files?.[0];
              // The same file can be chosen again after it was corrected.
              e.target.value = "";
              if (chosen) void preview(chosen);
            }}
          />
        </Box>
        {busy && (
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }} role="status">
            <CircularProgress size={18} />
            <Typography variant="body2">{t(`workbook.busy.${busy}`)}</Typography>
          </Box>
        )}
        {error && <Alert severity="error">{error}</Alert>}
        {outdated && <Alert severity="warning">{t("workbook.outdated")}</Alert>}
        {result && <Outcome result={result} fileName={file?.name ?? ""} lang={lang} />}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy !== null}>
          {t(result?.applied ? "common:actions.close" : "common:actions.cancel")}
        </Button>
        {!result?.applied && (
          <Button variant="contained" disabled={!ready || busy !== null} onClick={() => void apply()}>
            {ready ? t("workbook.importCount", { count: total }) : t("common:actions.import")}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}

function Outcome({
  result,
  fileName,
  lang,
}: {
  result: WorkbookResult;
  fileName: string;
  lang: "en" | "ar";
}) {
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
          columns: ["level", "sheet", "row", "column", "problem"].map((key) => ({ key, label: column(key) })),
          rows: result.issues.map((issue) => ({
            level: t(issue.level === "error" ? "workbook.error" : "workbook.warning"),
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
                  <TableCell>{t("workbook.column.sheet")}</TableCell>
                  <TableCell>{t("workbook.column.row")}</TableCell>
                  <TableCell>{t("workbook.column.column")}</TableCell>
                  <TableCell>{t("workbook.column.problem")}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {groups.slice(0, SHOWN).map(({ issue, rows, text }, i) => (
                  <TableRow key={i}>
                    <TableCell>
                      {t(issue.level === "error" ? "workbook.error" : "workbook.warning")}
                    </TableCell>
                    <TableCell>{issue.sheet}</TableCell>
                    <TableCell>
                      {rows.slice(0, ROWS_NAMED).join(", ")}
                      {rows.length > ROWS_NAMED &&
                        ` ${t("workbook.moreRows", { count: rows.length - ROWS_NAMED })}`}
                    </TableCell>
                    <TableCell>{issue.column?.[lang]}</TableCell>
                    <TableCell sx={{ overflowWrap: "anywhere" }}>{text}</TableCell>
                  </TableRow>
                ))}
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
                  <TableCell>{t("workbook.column.sheet")}</TableCell>
                  <TableCell>{t("workbook.column.row")}</TableCell>
                  <TableCell>{t("workbook.column.name")}</TableCell>
                  <TableCell>{t("workbook.column.action")}</TableCell>
                  <TableCell>{t("workbook.column.values")}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {result.changes.slice(0, SHOWN).map((change) => (
                  <TableRow key={`${change.sheet}:${change.row}`}>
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
