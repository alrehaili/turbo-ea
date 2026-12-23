/**
 * Conceptual → logical → physical, one row per chain recorded in the designer,
 * down to the catalog table it was read from. It shows what is recorded; it
 * does not claim the model is covered.
 */
import { Link as RouterLink } from "react-router";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import LinearProgress from "@mui/material/LinearProgress";
import Link from "@mui/material/Link";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useDateFormat } from "@/hooks/useDateFormat";
import type { DmTrace, DmTraceCell } from "@/types";
import { MODEL_KINDS } from "./modelKind";

function Cell({ cell }: { cell: DmTraceCell | null }) {
  const { t } = useTranslation("diagrams");
  const { formatDate } = useDateFormat();
  if (!cell) return <Typography variant="body2" color="text.secondary">{t("dataModels.cardLink.trace.none")}</Typography>;
  const s = cell.source;
  return (
    <Box>
      <Typography variant="body2" dir="auto" sx={{ fontWeight: 600 }}>
        {cell.namespace ? `${cell.namespace}.` : ""}
        {cell.name ?? t("dataModels.setup.missingEntity")}
      </Typography>
      <Link component={RouterLink} to={`/data-models/${cell.model.id}`} variant="caption" dir="auto">
        {cell.model.name}
      </Link>
      {cell.model.state === "observed" && (
        <Typography variant="caption" color="text.secondary"> · {t("dataModels.reverse.observed")}</Typography>
      )}
      {cell.pinned_revision != null && (
        <Typography variant="caption" component="div" color="text.secondary">
          {t("dataModels.cardLink.trace.pinned", { n: cell.pinned_revision })}
        </Typography>
      )}
      {cell.issue && (
        <Typography variant="caption" component="div" color="error">
          {t(`dataModels.cardLink.trace.issue.${cell.issue}`, { n: cell.latest_revision })}
        </Typography>
      )}
      {!!cell.untyped_columns && (
        <Typography variant="caption" component="div" color="error">
          {t("dataModels.cardLink.trace.untyped", { n: cell.untyped_columns })}
        </Typography>
      )}
      {s && (
        <Typography variant="caption" component="div" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
          <span dir="ltr">{s.fqn}</span>
          {s.connection && ` · ${s.connection}`}
          {s.fetched_at && ` · ${formatDate(s.fetched_at)}`}
        </Typography>
      )}
    </Box>
  );
}

export default function ModelTraceDialog({ modelId, onClose }: { modelId: string; onClose: () => void }) {
  const { t } = useTranslation("diagrams");
  const { data, loading, error } = useApiQuery<DmTrace>(`/data-models/${modelId}/trace`);
  return (
    <Dialog open onClose={onClose} maxWidth="lg" fullWidth>
      <DialogTitle>{t("dataModels.cardLink.trace.title")}</DialogTitle>
      <DialogContent>
        <Alert severity="info" sx={{ mb: 2 }}>{t("dataModels.cardLink.trace.help")}</Alert>
        {loading && <LinearProgress />}
        {error && <Alert severity="error">{error.message}</Alert>}
        {data && data.rows.length === 0 && <Typography>{t("dataModels.cardLink.trace.empty")}</Typography>}
        {!!data?.rows.length && (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  {MODEL_KINDS.map((k) => <TableCell key={k}>{t(`dataModels.kind.${k}`)}</TableCell>)}
                </TableRow>
              </TableHead>
              <TableBody>
                {data.rows.map((row, i) => (
                  <TableRow key={i} sx={{ verticalAlign: "top" }}>
                    {MODEL_KINDS.map((k) => <TableCell key={k} sx={{ minWidth: 180 }}><Cell cell={row[k]} /></TableCell>)}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
        {data?.truncated && (
          <Typography variant="caption" color="text.secondary">
            {t("dataModels.cardLink.trace.truncated", { n: data.rows.length, total: data.total })}
          </Typography>
        )}
      </DialogContent>
      <DialogActions><Button onClick={onClose}>{t("dataModels.close")}</Button></DialogActions>
    </Dialog>
  );
}
