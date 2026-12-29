/**
 * The GovOrg Excel workbook: download it, or import a filled one. An import
 * always shows its changes first, and is refused while the workbook has an
 * error (`backend/app/services/govorg_workbook`).
 */
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Typography from "@mui/material/Typography";
import { ApiError, api } from "@/api/client";
import MaterialSymbol from "@/components/MaterialSymbol";
import { saveBlob } from "@/lib/fileDownload";
import type { WorkbookResult } from "@/types";
import CollectorPicker from "./CollectorPicker";
import WorkbookOutcome from "./WorkbookOutcome";
import { collectorFileName, workbookLanguage } from "./govorgWorkbook";
import { useCollectorDomains } from "./useCollectorDomains";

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
        {result && <WorkbookOutcome result={result} fileName={file?.name ?? ""} lang={lang} />}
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
