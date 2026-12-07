/**
 * Read-only preview of cards of hidden card types and the visible types that
 * could replace them (fix plan Part 02). Nothing is converted from here.
 */
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useTypeLabel } from "@/hooks/useResolveLabel";

interface LegacyType {
  type: string;
  card_count: number;
  relation_count: number;
  sample: { id: string; name: string }[];
  candidates: string[];
  mapping: "unmapped" | "single_candidate" | "ambiguous";
}

export default function LegacyReconciliationDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation(["admin", "common"]);
  const { getType } = useMetamodel();
  const typeLabel = useTypeLabel();
  const label = (key: string) => (getType(key) ? typeLabel(getType(key)) : key);
  const { data, loading, error } = useApiQuery<{ types: LegacyType[]; total_cards: number }>(
    open ? "/metamodel/legacy-reconciliation" : null,
  );
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle>{t("metamodel.legacy.title")}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {t("metamodel.legacy.hint")}
        </Typography>
        {loading && <CircularProgress size={20} />}
        {error && <Alert severity="error">{t("metamodel.legacy.loadFailed")}</Alert>}
        {data && data.types.length === 0 && (
          <Alert severity="success">{t("metamodel.legacy.none")}</Alert>
        )}
        {data && data.types.length > 0 && (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>{t("metamodel.legacy.hiddenType")}</TableCell>
                <TableCell align="right">{t("metamodel.legacy.cards")}</TableCell>
                <TableCell align="right">{t("metamodel.legacy.relations")}</TableCell>
                <TableCell>{t("metamodel.legacy.candidates")}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {data.types.map((row) => (
                <TableRow key={row.type}>
                  <TableCell>
                    {label(row.type)}
                    <Typography variant="caption" color="text.secondary" component="div">
                      {row.sample.slice(0, 5).map((c) => c.name).join(", ")}
                      {row.card_count > 5 ? " …" : ""}
                    </Typography>
                  </TableCell>
                  <TableCell align="right">{row.card_count}</TableCell>
                  <TableCell align="right">{row.relation_count}</TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      sx={{ mr: 0.5 }}
                      color={row.mapping === "single_candidate" ? "success" : "warning"}
                      label={t(`metamodel.legacy.mapping.${row.mapping}`)}
                    />
                    {row.candidates.map(label).join(", ")}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("common:actions.close")}</Button>
      </DialogActions>
    </Dialog>
  );
}
