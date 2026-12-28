/**
 * The architecture figures of the GovOrg reports, inside the existing sections of
 * the dashboard. Each is the figure of its report and links to it. A figure whose
 * rule nobody ratified has no value, which is said in words and never shown as zero.
 */
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Chip from "@mui/material/Chip";
import LinearProgress from "@mui/material/LinearProgress";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useAuthContext } from "@/hooks/AuthContext";
import { useApiQuery } from "@/hooks/useApiQuery";
import { canAccessPath } from "@/lib/routePermissions";
import { isGovorg } from "@/lib/semantics";
import type { ExecutiveEaFigure, ExecutiveEaFigureKey, ExecutiveEaIndicators } from "@/types";
import { pct } from "./executiveFormat";

const FIGURE: Record<ExecutiveEaFigureKey, { icon: string; path: string }> = {
  strategic_coverage: { icon: "family_history", path: "/reports/strategy-cascade?view=capabilities" },
  digitalization: { icon: "devices", path: "/reports/digitization" },
  bypasses: { icon: "gpp_maybe", path: "/reports/executive-value" },
  significant_gaps: { icon: "difference", path: "/reports/capability-gaps" },
  overdue_exceptions: { icon: "event_busy", path: "/reports/exceptions-waivers" },
};

function Figure({ name, figure }: { name: ExecutiveEaFigureKey; figure: ExecutiveEaFigure }) {
  const { t } = useTranslation("common");
  const { user } = useAuthContext();
  const { icon, path } = FIGURE[name];
  const available = figure.status === "ok" && figure.value !== null;
  return (
    <Card variant="outlined" sx={{ flex: "1 1 260px", maxWidth: 460 }} data-testid={`ea-figure-${name}`}>
      <CardContent sx={{ display: "flex", flexDirection: "column", gap: 0.5, height: "100%" }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
          <MaterialSymbol icon={icon} size={18} />
          <Typography variant="subtitle2" fontWeight={700}>
            {t(`dashboard.executive.ea.${name}.title`)}
          </Typography>
        </Box>
        <Typography variant={available ? "h4" : "h6"} component="div" fontWeight={700} color={available ? undefined : "text.secondary"}>
          {available
            ? name === "strategic_coverage"
              ? pct(figure.value)
              : figure.value
            : t("dashboard.executive.ceo.notAvailable")}
        </Typography>
        <Typography variant="caption" color="text.secondary" component="div">
          {available
            ? t(`dashboard.executive.ea.${name}.detail`, { ...figure })
            : t(`dashboard.executive.ea.reason.${figure.reason}`)}
        </Typography>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, mt: "auto", pt: 1 }}>
          {available && figure.rule_ratified === false && (
            <Chip size="small" variant="outlined" color="info" label={t("dashboard.executive.ea.proposed")} />
          )}
          <Box sx={{ flex: 1 }} />
          {canAccessPath(user?.permissions, path.split("?")[0]) && (
            <Link component={RouterLink} to={path} variant="caption">
              {t("dashboard.executive.ea.open")}
            </Link>
          )}
        </Box>
      </CardContent>
    </Card>
  );
}

export default function ExecutiveEaFigures({ show }: { show: ExecutiveEaFigureKey[] }) {
  const { t } = useTranslation("common");
  const { data, error, loading } = useApiQuery<ExecutiveEaIndicators>(isGovorg() ? "/reports/executive/ea-indicators" : null);
  if (!isGovorg()) return null;
  return (
    <Box sx={{ my: 2 }} data-testid="ea-figures">
      <Typography variant="subtitle1" fontWeight={700}>
        {t("dashboard.executive.ea.title")}
      </Typography>
      <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 1 }}>
        {t("dashboard.executive.ea.hint")}
      </Typography>
      {loading && <LinearProgress />}
      {error && <Alert severity="error">{error.message || t("errors.generic")}</Alert>}
      {data?.restricted && (
        <Alert severity="info" sx={{ mb: 1 }}>
          {t("dashboard.executive.ea.restricted")}
        </Alert>
      )}
      {data && !error && (
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2 }}>
          {show.map((name) => (
            <Figure key={name} name={name} figure={data[name]} />
          ))}
        </Box>
      )}
    </Box>
  );
}
