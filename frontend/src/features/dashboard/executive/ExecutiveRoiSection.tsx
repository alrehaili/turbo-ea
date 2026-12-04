import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Chip from "@mui/material/Chip";
import Grid from "@mui/material/Grid";
import Link from "@mui/material/Link";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { formatMoney } from "@/features/benefits/benefitFormat";
import type { ExecutiveRoi, ExecutiveRoiWindow } from "@/types";
import { pct } from "./executiveFormat";

/**
 * Programme ROI, FIN-08 (Batch 4.4): the fiscal year and a rolling three
 * fiscal years side by side (D-15), for the initiatives tagged `roiScope`, in
 * the instance currency only (D-05). Benefit is Finance-confirmed and
 * allocated to those initiatives (D-14); forecasts never enter (D-31).
 */
export default function ExecutiveRoiSection({ roi }: { roi: ExecutiveRoi }) {
  const { t, i18n } = useTranslation("common");
  const k = (key: string, opts?: Record<string, unknown>) =>
    t(`dashboard.executive.benefitsPage.roiSection.${key}`, opts ?? {});
  const money = (v: number) => <bdi>{formatMoney(v, roi.currency, i18n.language)}</bdi>;

  const windowLabel = (w: ExecutiveRoiWindow) =>
    w.first_fiscal_year === w.last_fiscal_year
      ? t("fiscalYear.single", { year: w.last_fiscal_year })
      : t("fiscalYear.span", { from: w.first_fiscal_year, to: w.last_fiscal_year });

  const body = () => {
    if (roi.status === "restricted") {
      return (
        <Typography variant="body2" color="text.secondary">
          {t("benefits.amountRestricted")}
        </Typography>
      );
    }
    if (roi.reason?.code === "no_scope") {
      return (
        <Typography variant="body2" color="text.secondary">
          {k("noScope", { tag: roi.scope_tag })}
        </Typography>
      );
    }
    const rolling = roi.windows.find((w) => w.key === "rolling_3fy");
    const excluded = roi.windows.flatMap((w) => w.excluded_currencies);
    return (
      <>
        <Grid container spacing={2} sx={{ mb: 1 }}>
          {roi.windows.map((w) => (
            <Grid item xs={12} sm={6} key={w.key}>
              <Typography variant="caption" color="text.secondary" component="div">
                {w.key === "rolling_3fy" ? `${k("rollingWindow")} · ${windowLabel(w)}` : windowLabel(w)}
              </Typography>
              <Typography variant="h5" fontWeight={700} component="div" data-testid={`roi-${w.key}`}>
                {w.status === "ok" ? <bdi>{pct(w.value)}</bdi> : t("dashboard.executive.benefitsPage.notAvailable")}
              </Typography>
              {w.status !== "ok" && w.reason && (
                <Typography variant="caption" color="text.secondary" component="div">
                  {k(`reason.${w.reason.code}`)}
                </Typography>
              )}
              <Typography variant="body2" component="div">
                {k("benefit")}: {money(w.benefit)}
              </Typography>
              <Typography variant="body2" component="div">
                {k("cost")}: {money(w.cost)}
              </Typography>
              <Typography variant="body2" component="div">
                {k("net")}: {money(w.net)}
              </Typography>
              <Typography variant="caption" color="text.secondary" component="div">
                {k("actuals", { count: w.confirmed_actuals })}
              </Typography>
            </Grid>
          ))}
        </Grid>
        {excluded.length > 0 && (
          <Alert severity="info" sx={{ mb: 1 }}>
            {k("excludedCurrencies", {
              currencies: Array.from(new Set(excluded.map((e) => e.currency))).join(", "),
              currency: roi.currency,
            })}
          </Alert>
        )}
        {(roi.undated_cost_lines ?? 0) > 0 && (
          <Alert severity="warning" sx={{ mb: 1 }}>
            {k("undated", { count: roi.undated_cost_lines })}
          </Alert>
        )}
        {rolling && rolling.initiatives.length > 0 && (
          <>
            <Typography variant="caption" fontWeight={700} component="div" sx={{ mt: 1 }}>
              {k("composition", { window: windowLabel(rolling) })}
            </Typography>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>{k("initiative")}</TableCell>
                  <TableCell align="right">{k("benefit")}</TableCell>
                  <TableCell align="right">{k("cost")}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rolling.initiatives.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <Link component={RouterLink} to={row.path}>
                        {row.name}
                      </Link>
                    </TableCell>
                    <TableCell align="right">{money(row.benefit)}</TableCell>
                    <TableCell align="right">{money(row.cost)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </>
        )}
      </>
    );
  };

  return (
    <Card variant="outlined" sx={{ height: "100%" }}>
      <CardContent>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 0.5, flexWrap: "wrap" }}>
          <Typography variant="subtitle1" fontWeight={700} sx={{ flex: 1 }}>
            {t("dashboard.executive.benefitsPage.roi")}
          </Typography>
          <Chip size="small" variant="outlined" label={roi.kpi} />
        </Box>
        <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 1.5 }}>
          {k("hint", {
            tag: roi.scope_tag,
            count: roi.initiatives_in_scope ?? 0,
          })}
        </Typography>
        {body()}
      </CardContent>
    </Card>
  );
}
