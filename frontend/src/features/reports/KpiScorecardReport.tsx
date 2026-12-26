/**
 * KpiScorecardReport — NORA PRM scorecard: every KPI card with its recorded
 * baseline, actual and target values, the progress between them, and whether
 * the actual value was verified by a second person. A missing value shows "—",
 * never 0. The server reads the values (`services/kpi_values.py`).
 * [FORK FEATURE] — noraPlan.md WP4.2.
 */
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Link from "@mui/material/Link";
import Paper from "@mui/material/Paper";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { useFieldValue } from "@/features/govorg-reports/useFieldValue";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useDateFormat } from "@/hooks/useDateFormat";
import { fieldKey } from "@/lib/semantics";

interface ScorecardKpi {
  id: string;
  name: string;
  unit: string | null;
  baseline: number | null;
  actual: number | null;
  target: number | null;
  measured_on: string | null;
  target_on: string | null;
  progress: number | null;
  measurement: "verified" | "recorded" | "not_measured";
  period: { key: string; value: number; status: string } | null;
}
interface Scorecard {
  kpis: ScorecardKpi[];
  summary: { kpis: number; measured: number; verified: number };
}

function progressColor(progress: number | null): "default" | "success" | "warning" | "error" {
  if (progress === null) return "default";
  if (progress >= 90) return "success";
  return progress >= 50 ? "warning" : "error";
}

export default function KpiScorecardReport() {
  const { t } = useTranslation(["reports", "common"]);
  const { text } = useFieldValue();
  const { formatDate } = useDateFormat();
  const { data, error } = useApiQuery<Scorecard>("/reports/kpi-scorecard");

  if (error) {
    return (
      <Box sx={{ p: 3 }}>
        <Alert severity="error">{error.message}</Alert>
      </Box>
    );
  }
  if (!data) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  const dated = (value: number | null, on: string | null) => (
    <>
      {value ?? "—"}
      {value !== null && on && (
        <Typography variant="caption" color="text.secondary" component="div">
          {formatDate(on)}
        </Typography>
      )}
    </>
  );

  return (
    <Box sx={{ p: 3 }}>
      <Typography variant="h5" fontWeight={700} sx={{ mb: 0.5 }}>
        {t("kpiScorecard.title")}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        {t("kpiScorecard.subtitle")}
      </Typography>
      {data.kpis.length === 0 ? (
        <Alert severity="info">{t("kpiScorecard.empty")}</Alert>
      ) : (
        <>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {t("kpiScorecard.summary", { ...data.summary })}
          </Typography>
          <Paper variant="outlined" sx={{ overflowX: "auto" }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell sx={{ fontWeight: 700 }}>{t("kpiScorecard.colKpi")}</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>{t("kpiScorecard.colUnit")}</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>
                    {t("kpiScorecard.colBaseline")}
                  </TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>
                    {t("kpiScorecard.colCurrent")}
                  </TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>
                    {t("kpiScorecard.colTarget")}
                  </TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>{t("kpiScorecard.colProgress")}</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>{t("kpiScorecard.colMeasurement")}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {data.kpis.map((kpi) => (
                  <TableRow key={kpi.id} hover>
                    <TableCell>
                      <Link component={RouterLink} to={`/cards/${kpi.id}`} underline="hover" dir="auto">
                        {kpi.name}
                      </Link>
                    </TableCell>
                    <TableCell>{text(fieldKey("kpiUnit"), kpi.unit)}</TableCell>
                    <TableCell align="right">{kpi.baseline ?? "—"}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 600 }}>
                      {dated(kpi.actual, kpi.measured_on)}
                    </TableCell>
                    <TableCell align="right">{dated(kpi.target, kpi.target_on)}</TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        color={progressColor(kpi.progress)}
                        label={kpi.progress === null ? "—" : `${kpi.progress}%`}
                        sx={{ minWidth: 64 }}
                      />
                    </TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        variant="outlined"
                        color={kpi.measurement === "verified" ? "success" : "default"}
                        label={t(`kpiScorecard.measurement.${kpi.measurement}`)}
                      />
                      {kpi.period && kpi.measurement !== "verified" && (
                        <Typography variant="caption" color="text.secondary" component="div">
                          {t(`kpiScorecard.period.${kpi.period.status}`, {
                            period: kpi.period.key,
                            value: kpi.period.value,
                          })}
                        </Typography>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Paper>
        </>
      )}
    </Box>
  );
}
