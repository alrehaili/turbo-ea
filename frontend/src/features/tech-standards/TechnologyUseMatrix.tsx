/**
 * Product and version against the applications and infrastructure that use it
 * (GovOrg, FC05-11 viewpoint). Each name carries its own result.
 */
import { useMemo } from "react";
import { Link as RouterLink } from "react-router";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import LinearProgress from "@mui/material/LinearProgress";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { useApiQuery } from "@/hooks/useApiQuery";
import type { TechnologyDeployment } from "@/types";
import type { ComplianceAssessment } from "./complianceAssessment";
import { RESULT_COLOR, RESULTS } from "./standardStatus";
import { useScopeLabels } from "./useScopeLabels";

interface Row {
  product: TechnologyDeployment["product"];
  version: string | null;
  category: string | null;
  uses: TechnologyDeployment[];
}

export default function TechnologyUseMatrix() {
  const { t } = useTranslation(["reports", "common"]);
  const { label } = useScopeLabels();
  const { data, loading, error } = useApiQuery<{
    deployments: TechnologyDeployment[];
    results: Record<string, number>;
    assessment: ComplianceAssessment;
  }>("/tech-standards/compliance-scan");

  const rows = useMemo(() => {
    const found = new Map<string, Row>();
    for (const use of data?.deployments ?? []) {
      const row = found.get(use.product.id) ?? {
        product: use.product,
        version: use.product_version,
        category: use.product_category,
        uses: [],
      };
      row.uses.push(use);
      found.set(use.product.id, row);
    }
    return [...found.values()].sort((a, b) => a.product.name.localeCompare(b.product.name));
  }, [data]);

  if (loading && !data) return <LinearProgress />;
  if (error) return <Alert severity="error">{error.message}</Alert>;
  if (rows.length === 0) return <Alert severity="info">{t("techStandards.use.empty")}</Alert>;

  const chips = (uses: TechnologyDeployment[]) => (
    <Box sx={{ display: "flex", gap: 0.5, flexWrap: "wrap" }}>
      {uses.length === 0 && "—"}
      {uses.map((u) => (
        <Chip
          key={`${u.asset.id}:${u.usage_role}`}
          size="small"
          clickable
          component={RouterLink}
          to={`/cards/${u.asset.id}`}
          color={RESULT_COLOR[u.result]}
          variant="outlined"
          label={[u.asset.name, label("usage_roles", u.usage_role), t(`techStandards.result.${u.result}`)]
            .filter(Boolean)
            .join(" · ")}
        />
      ))}
    </Box>
  );

  const pct = data?.assessment.status === "ok" ? data.assessment.compliance_pct : null;
  return (
    <>
      <Stack direction="row" useFlexGap sx={{ gap: 1, mb: 2, flexWrap: "wrap" }}>
        <Chip
          size="small"
          label={pct == null ? t("techStandards.scanNotAssessed") : t("techStandards.use.compliance", { pct })}
        />
        {RESULTS.map((r) => (
          <Chip
            key={r}
            size="small"
            variant="outlined"
            color={RESULT_COLOR[r]}
            label={`${t(`techStandards.result.${r}`)}: ${data?.results[r] ?? 0}`}
          />
        ))}
      </Stack>
      <Paper variant="outlined" sx={{ overflowX: "auto" }}>
        <Table size="small" sx={{ minWidth: 800 }}>
          <TableHead>
            <TableRow>
              <TableCell>{t("techStandards.use.product")}</TableCell>
              <TableCell>{t("techStandards.use.applications")}</TableCell>
              <TableCell>{t("techStandards.use.infrastructure")}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.product.id}>
                <TableCell sx={{ verticalAlign: "top" }}>
                  <Typography variant="body2" sx={{ fontWeight: 600 }} dir="auto">
                    {row.product.name}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {[label("categories", row.category), row.version].filter(Boolean).join(" · ")}
                  </Typography>
                </TableCell>
                <TableCell>{chips(row.uses.filter((u) => u.asset.type === "Application"))}</TableCell>
                <TableCell>{chips(row.uses.filter((u) => u.asset.type !== "Application"))}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Paper>
    </>
  );
}
