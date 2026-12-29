/**
 * Data Classification & Sensitivity Heatmap
 * Shows data objects by classification and sensitivity level.
 * Part of Phase 6: Data Architecture Views.
 */

import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import Paper from "@mui/material/Paper";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import InputAdornment from "@mui/material/InputAdornment";
import MaterialSymbol from "@/components/MaterialSymbol";
import { api } from "@/api/client";
import { SEVERITY_COLORS } from "@/theme/tokens";
import ReportShell from "./ReportShell";
import { useDataClassification } from "./useDataClassification";

type DataObject = { name: string; attributes?: Record<string, unknown> | null };

interface ClassificationRow {
  classification: string;
  count: number;
  sensitive: number;
}

/** The data objects counted under the value `of` gives, the largest group first. */
function groupRows(
  objects: DataObject[],
  of: (attributes: DataObject["attributes"]) => string,
  isSensitive: (attributes: DataObject["attributes"]) => boolean,
): ClassificationRow[] {
  const rows = new Map<string, ClassificationRow>();
  for (const { attributes } of objects) {
    const key = of(attributes);
    const row = rows.get(key) ?? { classification: key, count: 0, sensitive: 0 };
    row.count += 1;
    if (isSensitive(attributes)) row.sensitive += 1;
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => b.count - a.count);
}

export default function DataClassificationReport() {
  const { t } = useTranslation(["reports"]);
  const { classification, sensitivity, isSensitive } = useDataClassification();
  const [search, setSearch] = useState("");
  const [data, setData] = useState<DataObject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Fetch DataObjects
  useEffect(() => {
    const fetch = async () => {
      try {
        setLoading(true);
        setError(null);
        const response = await api.get<{ items: DataObject[] }>("/cards?type=DataObject&page_size=1000");
        setData(Array.isArray(response) ? response : response.items || []);
      } catch (err) {
        console.error("Failed to fetch data classification:", err);
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    };
    fetch();
  }, []);

  const shown = useMemo(() => {
    const q = search.toLowerCase();
    return data.filter((obj) => obj.name.toLowerCase().includes(q));
  }, [data, search]);
  const unclassified = t("dataClassification.unclassified");
  const classifications = useMemo(
    () => groupRows(shown, (a) => classification(a) ?? unclassified, isSensitive),
    [shown, classification, isSensitive, unclassified],
  );
  // The sensitivity has its own table: it is another scale, not a classification.
  const sensitivities = useMemo(
    () => groupRows(shown.filter((o) => sensitivity(o.attributes)), (a) => sensitivity(a)!, isSensitive),
    [shown, sensitivity, isSensitive],
  );

  const stats = useMemo(
    () => ({
      total: data.length,
      classified: data.filter((d) => classification(d.attributes)).length,
      sensitivityOnly: data.filter(
        (d) => !classification(d.attributes) && sensitivity(d.attributes),
      ).length,
      sensitive: data.filter((d) => isSensitive(d.attributes)).length,
    }),
    [data, classification, sensitivity, isSensitive],
  );

  return (
    <ReportShell title={t("dataClassification.title", "Data Classification & Sensitivity")} icon="security" loading={loading} error={error} description={t("dataClassification.subtitle", "Track data object classifications and sensitivity levels across your organization.")}>
      {!loading && stats.total === 0 && !error && <Alert severity="info">{t("dataClassification.empty", "No data objects found.")}</Alert>}

      {!loading && stats.total > 0 && (
        <>
          {/* KPI Cards */}
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(3, 1fr)" }, gap: 2, mb: 3 }}>
            <Paper sx={{ p: 2, textAlign: "center" }}>
              <Typography variant="h6" sx={{ fontWeight: 700 }}>
                {stats.total}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {t("dataClassification.metric.total", "Total Objects")}
              </Typography>
            </Paper>
            <Paper sx={{ p: 2, textAlign: "center" }}>
              <Typography variant="h6" sx={{ fontWeight: 700, color: "primary.main" }}>
                {stats.classified}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {t("dataClassification.metric.classified", "Classified")}
              </Typography>
            </Paper>
            <Paper sx={{ p: 2, textAlign: "center" }}>
              <Typography variant="h6" sx={{ fontWeight: 700, color: SEVERITY_COLORS.high }}>
                {stats.sensitive}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {t("dataClassification.metric.sensitive", "Sensitive")}
              </Typography>
            </Paper>
          </Box>

          {/* Search */}
          <TextField
            size="small"
            placeholder={t("dataClassification.search", "Search data objects…")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <MaterialSymbol icon="search" size={18} color="disabled" />
                  </InputAdornment>
                ),
              },
            }}
            sx={{ mb: 2, maxWidth: 360 }}
          />

          {/* Classification Table */}
          <GroupTable
            rows={classifications}
            title={t("dataClassification.col.classification", "Classification")}
          />
          {sensitivities.length > 0 && (
            <>
              <Alert severity={stats.sensitivityOnly > 0 ? "warning" : "info"} sx={{ mt: 3, mb: 1 }}>
                {stats.sensitivityOnly > 0
                  ? t("dataClassification.sensitivityOnly", { count: stats.sensitivityOnly })
                  : t("dataClassification.sensitivityNote")}
              </Alert>
              <GroupTable rows={sensitivities} title={t("dataClassification.col.sensitivity")} />
            </>
          )}

          {classifications.length === 0 && search && (
            <Alert severity="info" sx={{ mt: 2 }}>
              {t("dataClassification.noResults", "No results found for your search.")}
            </Alert>
          )}
        </>
      )}
    </ReportShell>
  );
}

function GroupTable({ rows, title }: { rows: ClassificationRow[]; title: string }) {
  const { t } = useTranslation(["reports"]);
  return (
    <Paper variant="outlined">
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell sx={{ fontWeight: 700 }}>{title}</TableCell>
            <TableCell sx={{ fontWeight: 700, width: 80, textAlign: "center" }}>
              {t("dataClassification.col.count", "Count")}
            </TableCell>
            <TableCell sx={{ fontWeight: 700, width: 100, textAlign: "center" }}>
              {t("dataClassification.col.sensitive", "Sensitive")}
            </TableCell>
            <TableCell sx={{ fontWeight: 700, width: 100, textAlign: "center" }}>
              {t("dataClassification.col.percentage", "%")}
            </TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.classification} hover>
              <TableCell sx={{ fontWeight: 600 }}>{row.classification}</TableCell>
              <TableCell sx={{ textAlign: "center" }}>{row.count}</TableCell>
              <TableCell sx={{ textAlign: "center" }}>
                {row.sensitive > 0 ? (
                  <Chip size="small" label={row.sensitive} color="error" variant="outlined" />
                ) : (
                  0
                )}
              </TableCell>
              <TableCell sx={{ textAlign: "center" }}>
                {Math.round((row.sensitive / row.count) * 100)}%
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Paper>
  );
}
