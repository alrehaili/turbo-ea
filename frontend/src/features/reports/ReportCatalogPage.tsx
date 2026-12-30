/** Every report the user may open, by architecture domain, searchable by name or question. */
import { useMemo, useState } from "react";
import { Link as RouterLink } from "react-router";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import CardActionArea from "@mui/material/CardActionArea";
import Chip from "@mui/material/Chip";
import InputAdornment from "@mui/material/InputAdornment";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { canAccessPath } from "@/lib/routePermissions";
import { routePermissionsFor } from "@/components/RequirePermission";
import { hasPermission } from "@/components/RequirePermission";
import { useAuthContext } from "@/hooks/AuthContext";
import { useFrameworkProfile } from "@/hooks/useFrameworkProfile";
import { useMetamodel } from "@/hooks/useMetamodel";
import { inactivePaths, menuRowsFor, profileHiddenPaths } from "@/layouts/navItems";
import { aboutKey, REPORT_GROUPS, REPORT_PURPOSES, type ReportPurpose } from "@/layouts/reportCatalog";
import ReportShell from "./ReportShell";

export default function ReportCatalogPage() {
  const { t } = useTranslation(["reports", "nav"]);
  const { user } = useAuthContext();
  const { profile: frameworkProfile } = useFrameworkProfile();
  const { types } = useMetamodel();
  const [query, setQuery] = useState("");
  const [purpose, setPurpose] = useState<ReportPurpose | "">("");

  const groups = useMemo(() => {
    const hidden = new Set([...profileHiddenPaths(frameworkProfile), ...inactivePaths(frameworkProfile, types)]);
    const permissions = routePermissionsFor(user);
    return REPORT_GROUPS.map((group) => ({
      key: group.labelKey,
      rows: group.reports
        .filter(
          (r) =>
            !hidden.has(r.path) &&
            canAccessPath(permissions, r.path) &&
            (!r.permission || hasPermission(permissions, r.permission)),
        )
        .map((r) => ({ ...r, label: t(`nav:${r.labelKey}`), aboutText: t(`nav:${aboutKey(r)}`) })),
    }));
  }, [frameworkProfile, types, user, t]);

  const shown = groups
    .map((g) => ({ ...g, rows: menuRowsFor(g.rows, query).filter((r) => !purpose || r.purpose === purpose) }))
    .filter((g) => g.rows.length > 0);
  const count = shown.reduce((sum, g) => sum + g.rows.length, 0);

  return (
    <ReportShell
      title={t("nav:reports.catalog")}
      icon="manage_search"
      description={t("catalog.subtitle")}
      disableExport
      toolbar={
        <>
          <TextField
            size="small"
            autoFocus
            placeholder={t("catalog.search")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            sx={{ width: { xs: "100%", sm: 360 } }}
            slotProps={{
              htmlInput: { "aria-label": t("catalog.search") },
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <MaterialSymbol icon="search" size={18} />
                  </InputAdornment>
                ),
              },
            }}
          />
          <TextField
            select
            size="small"
            label={t("catalog.purpose")}
            value={purpose}
            slotProps={{ select: { displayEmpty: true } }}
            onChange={(e) => setPurpose(e.target.value as ReportPurpose | "")}
            sx={{ minWidth: 180 }}
          >
            <MenuItem value="">{t("catalog.allPurposes")}</MenuItem>
            {REPORT_PURPOSES.map((p) => (
              <MenuItem key={p} value={p}>
                {t(`nav:reports.purpose.${p}`)}
              </MenuItem>
            ))}
          </TextField>
          <Typography variant="body2" color="text.secondary" role="status">
            {t("catalog.count", { count })}
          </Typography>
        </>
      }
    >
      {count === 0 && <Alert severity="info">{t("catalog.none")}</Alert>}
      {shown.map((group) => (
        <Box key={group.key} component="section" sx={{ mb: 3 }}>
          <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 700, mb: 1 }}>
            {t(`nav:${group.key}`)}
          </Typography>
          <Box
            sx={{
              display: "grid",
              gap: 1.5,
              gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", md: "repeat(3, 1fr)" },
            }}
          >
            {group.rows.map((report) => (
              <Card key={report.path} variant="outlined">
                <CardActionArea
                  component={RouterLink}
                  to={report.path}
                  sx={{ p: 1.5, height: "100%", display: "flex", alignItems: "flex-start", gap: 1.5 }}
                >
                  <MaterialSymbol icon={report.icon} size={22} />
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="subtitle2">{report.label}</Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 0.75 }}>
                      {report.aboutText}
                    </Typography>
                    <Chip size="small" variant="outlined" label={t(`nav:reports.purpose.${report.purpose}`)} />
                  </Box>
                </CardActionArea>
              </Card>
            ))}
          </Box>
        </Box>
      ))}
    </ReportShell>
  );
}
