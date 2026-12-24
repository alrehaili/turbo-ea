/**
 * The technology standards check on a GovOrg workspace: every actual use of a
 * product with its result. The vendor's support date, the GovOrg classification
 * and the compliance result are three columns, because they are three facts.
 */
import { useMemo, useState } from "react";
import { Link as RouterLink } from "react-router";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Link from "@mui/material/Link";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TablePagination from "@mui/material/TablePagination";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { api } from "@/api/client";
import { useDateFormat } from "@/hooks/useDateFormat";
import { inkOn } from "@/lib/color";
import type { TechnologyDeployment } from "@/types";
import { assessmentView, type ComplianceAssessment } from "./complianceAssessment";
import { RESULT_COLOR, RESULTS, STANDARD_STATUS_COLOR, type StandardResult } from "./standardStatus";
import { useScopeLabels } from "./useScopeLabels";

const PAGE = 50;

interface Props {
  deployments: TechnologyDeployment[];
  results: Record<string, number>;
  assessment: ComplianceAssessment | undefined;
  canRequest: boolean;
  canRecord: boolean;
  onChanged: () => void | Promise<void>;
}

type Form =
  | { kind: "exception"; use: TechnologyDeployment }
  | { kind: "record" };

export default function DeploymentCompliance({
  deployments,
  results,
  assessment,
  canRequest,
  canRecord,
  onChanged,
}: Props) {
  const { t } = useTranslation(["reports", "common"]);
  const { formatDate } = useDateFormat();
  const { label } = useScopeLabels();
  const [filter, setFilter] = useState<StandardResult | null>(null);
  const [page, setPage] = useState(0);
  const [form, setForm] = useState<Form | null>(null);
  const [first, setFirst] = useState("");
  const [second, setSecond] = useState("");
  const [expiry, setExpiry] = useState("");
  const [environment, setEnvironment] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const view = assessmentView(assessment);
  const shown = useMemo(
    () => (filter ? deployments.filter((d) => d.result === filter) : deployments),
    [deployments, filter],
  );

  const open = (next: Form) => {
    setFirst("");
    setSecond("");
    setExpiry("");
    // One environment needs no choice; several must be chosen from, or all covered.
    setEnvironment(next.kind === "exception" && next.use.environments.length === 1 ? next.use.environments[0] : "");
    setFailure(null);
    setSaved(false);
    setForm(next);
  };

  const submit = async () => {
    if (!form) return;
    setBusy(true);
    setFailure(null);
    try {
      if (form.kind === "record") {
        await api.post("/architecture-assessments/from-standards-check", { title: first, scope: second });
        setSaved(true);
      } else if (form.use.standard) {
        await api.post(`/tech-standards/${form.use.standard.id}/exceptions`, {
          card_id: form.use.asset.id,
          product_id: form.use.product.id,
          product_version: form.use.product_version,
          usage_role: form.use.usage_role,
          environment: environment || null,
          justification: first,
          compensating_controls: second || null,
          expiry_date: expiry,
        });
        await onChanged();
      }
      setForm(null);
    } catch (err) {
      setFailure(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const incomplete = !first.trim() || (form?.kind === "record" ? !second.trim() : !expiry);

  return (
    <Box>
      {view.kind === "unassessed" && (
        <Alert severity="info" sx={{ mb: 2 }} data-testid="compliance-unassessed">
          {t("techStandards.use.unassessed")}
          {view.reasonCode && (
            <Box component="span" sx={{ display: "block" }}>
              {t(`common:dashboard.executive.reason.${view.reasonCode}`, { defaultValue: view.reasonCode })}
            </Box>
          )}
        </Alert>
      )}
      {saved && (
        <Alert severity="success" sx={{ mb: 2 }} onClose={() => setSaved(false)}>
          {t("techStandards.use.recorded")}
        </Alert>
      )}
      <Stack direction="row" useFlexGap sx={{ gap: 1, mb: 2, flexWrap: "wrap", alignItems: "center" }}>
        <Chip
          size="small"
          label={
            view.kind === "assessed" && assessment?.compliance_pct != null
              ? t("techStandards.use.compliance", { pct: assessment.compliance_pct })
              : t("techStandards.scanNotAssessed")
          }
        />
        {view.kind === "assessed" && (
          <Chip
            size="small"
            variant="outlined"
            data-testid="compliance-coverage"
            label={t("techStandards.scanAssessedCoverage", {
              assessed: view.assessed,
              population: view.population,
              pct: view.coveragePct ?? "—",
            })}
          />
        )}
        <Box sx={{ flex: 1 }} />
        {canRecord && deployments.length > 0 && (
          <Button size="small" variant="outlined" onClick={() => open({ kind: "record" })}>
            {t("techStandards.use.record")}
          </Button>
        )}
      </Stack>
      <Stack direction="row" useFlexGap sx={{ gap: 1, mb: 2, flexWrap: "wrap" }}>
        {RESULTS.map((r) => (
          <Chip
            key={r}
            size="small"
            clickable
            color={RESULT_COLOR[r]}
            variant={filter === r ? "filled" : "outlined"}
            aria-pressed={filter === r}
            label={`${t(`techStandards.result.${r}`)}: ${results[r] ?? 0}`}
            onClick={() => {
              setFilter(filter === r ? null : r);
              setPage(0);
            }}
          />
        ))}
      </Stack>
      <Paper variant="outlined" sx={{ overflowX: "auto" }}>
        <Table size="small" sx={{ minWidth: 1000 }}>
          <TableHead>
            <TableRow>
              <TableCell>{t("techStandards.use.asset")}</TableCell>
              <TableCell>{t("techStandards.use.product")}</TableCell>
              <TableCell>{t("techStandards.scope.role")}</TableCell>
              <TableCell>{t("techStandards.scope.environment")}</TableCell>
              <TableCell>{t("techStandards.use.vendorSupport")}</TableCell>
              <TableCell>{t("techStandards.use.classification")}</TableCell>
              <TableCell>{t("techStandards.use.result")}</TableCell>
              <TableCell />
            </TableRow>
          </TableHead>
          <TableBody>
            {shown.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} align="center" sx={{ py: 4, color: "text.secondary" }}>
                  {t("techStandards.use.empty")}
                </TableCell>
              </TableRow>
            )}
            {shown.slice(page * PAGE, (page + 1) * PAGE).map((d) => (
              <TableRow
                key={`${d.asset.id}:${d.product.id}:${d.product_version}:${d.usage_role}`}
                hover
              >
                <TableCell>
                  <Link component={RouterLink} to={`/cards/${d.asset.id}`} dir="auto">
                    {d.asset.name}
                  </Link>
                </TableCell>
                <TableCell>
                  <Link component={RouterLink} to={`/cards/${d.product.id}`} dir="auto">
                    {d.product.name}
                  </Link>
                  <Typography variant="caption" color="text.secondary" component="div">
                    {[label("categories", d.product_category), d.product_version].filter(Boolean).join(" · ")}
                  </Typography>
                </TableCell>
                <TableCell>{label("usage_roles", d.usage_role) || "—"}</TableCell>
                <TableCell>{d.environments.map((e) => label("environments", e)).join(", ") || "—"}</TableCell>
                <TableCell>
                  {d.vendor_support_end ? formatDate(d.vendor_support_end) : "—"}
                  {d.vendor_extended_support_end && (
                    <Typography variant="caption" color="text.secondary" component="div">
                      {t("techStandards.use.extended", { date: formatDate(d.vendor_extended_support_end) })}
                    </Typography>
                  )}
                </TableCell>
                <TableCell>
                  {d.standard ? (
                    <>
                      <Chip
                        size="small"
                        label={t(`techStandards.status.${d.standard.status}`, d.standard.status)}
                        sx={{
                          bgcolor: STANDARD_STATUS_COLOR[d.standard.status],
                          color: STANDARD_STATUS_COLOR[d.standard.status]
                            ? inkOn(STANDARD_STATUS_COLOR[d.standard.status])
                            : undefined,
                        }}
                      />
                      <Typography variant="caption" color="text.secondary" component="div" dir="auto">
                        {d.standard.name}
                      </Typography>
                    </>
                  ) : (
                    t("techStandards.status.not_assessed")
                  )}
                </TableCell>
                <TableCell>
                  <Chip size="small" color={RESULT_COLOR[d.result]} label={t(`techStandards.result.${d.result}`)} />
                  <Typography variant="caption" color="text.secondary" component="div">
                    {d.reason && t(`techStandards.reason.${d.reason}`, d.reason)}
                    {d.exception_expiry &&
                      t("techStandards.use.until", { date: formatDate(d.exception_expiry) })}
                  </Typography>
                </TableCell>
                <TableCell align="right">
                  {canRequest && d.result === "non_compliant" && d.standard && (
                    <Button size="small" onClick={() => open({ kind: "exception", use: d })}>
                      {t("techStandards.use.requestException")}
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {shown.length > PAGE && (
          <TablePagination
            component="div"
            count={shown.length}
            page={page}
            rowsPerPage={PAGE}
            rowsPerPageOptions={[PAGE]}
            onPageChange={(_, next) => setPage(next)}
          />
        )}
      </Paper>

      <Dialog open={form !== null} onClose={() => setForm(null)} fullWidth maxWidth="sm">
        <DialogTitle>
          {t(form?.kind === "record" ? "techStandards.use.record" : "techStandards.use.requestException")}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {failure && <Alert severity="error">{failure}</Alert>}
            <Typography variant="body2" color="text.secondary">
              {form?.kind === "exception"
                ? t("techStandards.use.exceptionHelp", {
                    asset: form.use.asset.name,
                    product: [form.use.product.name, form.use.product_version].filter(Boolean).join(" "),
                    standard: form.use.standard?.name,
                  })
                : t("techStandards.use.recordHelp")}
            </Typography>
            <TextField
              required
              multiline={form?.kind === "exception"}
              minRows={form?.kind === "exception" ? 2 : undefined}
              label={t(form?.kind === "record" ? "techStandards.name" : "techStandards.colJustification")}
              value={first}
              onChange={(e) => setFirst(e.target.value)}
            />
            <TextField
              required={form?.kind === "record"}
              multiline
              minRows={2}
              label={t(form?.kind === "record" ? "techStandards.use.recordScope" : "techStandards.colControls")}
              value={second}
              onChange={(e) => setSecond(e.target.value)}
            />
            {form?.kind === "exception" && form.use.environments.length > 0 && (
              <TextField
                select
                label={t("techStandards.scope.environment")}
                value={environment}
                onChange={(e) => setEnvironment(e.target.value)}
              >
                <MenuItem value="">{t("techStandards.scope.anyEnvironment")}</MenuItem>
                {form.use.environments.map((key) => (
                  <MenuItem key={key} value={key}>
                    {label("environments", key)}
                  </MenuItem>
                ))}
              </TextField>
            )}
            {form?.kind === "exception" && (
              <TextField
                required
                type="date"
                label={t("techStandards.colExpiry")}
                value={expiry}
                onChange={(e) => setExpiry(e.target.value)}
              />
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setForm(null)}>{t("common:actions.cancel")}</Button>
          <Button variant="contained" onClick={submit} disabled={busy || incomplete}>
            {t("common:actions.save")}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
