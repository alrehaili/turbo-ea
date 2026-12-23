import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import CardPicker, { type CardOption } from "@/components/CardPicker";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import Button from "@mui/material/Button";
import Tooltip from "@mui/material/Tooltip";
import Chip from "@mui/material/Chip";
import Badge from "@mui/material/Badge";
import Tabs from "@mui/material/Tabs";
import Tab from "@mui/material/Tab";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
import TextField from "@mui/material/TextField";
import MenuItem from "@mui/material/MenuItem";
import CircularProgress from "@mui/material/CircularProgress";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import MaterialSymbol from "@/components/MaterialSymbol";
import { api } from "@/api/client";
import { useAuthContext } from "@/hooks/AuthContext";
import { usePermissions } from "@/hooks/usePermissions";
import ExceptionLifecycleActions from "./ExceptionLifecycleActions";
import TechRadarPolar from "./TechRadarPolar";
import { assessmentView, type ComplianceAssessment } from "./complianceAssessment";
import DeploymentCompliance from "./DeploymentCompliance";
import StandardScopeEditor from "./StandardScopeEditor";
import { GOVORG_CLASSIFICATIONS, RADAR_STATUSES, STANDARD_STATUS_COLOR as STATUS_COLOR } from "./standardStatus";
import { scopePayload, useScopeLabels } from "./useScopeLabels";
import { useOptionLabel } from "@/hooks/useResolveLabel";
import { inkOn } from "@/lib/color";
import { categoryTypeKey, isGovorg } from "@/lib/semantics";
import { FORK_PALETTE } from "@/theme/tokens";
import type { StandardScope, StandardScopeOption, TechnologyDeployment } from "@/types";

const CATEGORIES = ["technology", "cloud", "integration", "data", "security", "other"] as const;
type Category = (typeof CATEGORIES)[number];
type Status = string;

type Mandate = "mandatory" | "recommended" | "optional";
const MANDATES: Mandate[] = ["mandatory", "recommended", "optional"];

interface StandardRow {
  id: string;
  name: string;
  category: Category;
  status: Status;
  open_exceptions?: number;
  // NORA TRM metadata (noraPlan.md WP1.3)
  standard_body?: string | null;
  mandate?: Mandate;
  review_date?: string | null;
  spec_url?: string | null;
  trm_code?: string | null;
  tech_category?: { id: string; name: string; type: string } | null;
}

interface StandardForm {
  name: string;
  category: Category;
  status: Status;
  standard_body: string;
  mandate: Mandate;
  review_date: string;
  spec_url: string;
  trm_code: string;
  tech_category: CardOption | null;
}

const EMPTY_FORM: StandardForm = {
  name: "",
  category: "technology",
  status: "allowed",
  standard_body: "",
  mandate: "recommended",
  review_date: "",
  spec_url: "",
  trm_code: "",
  tech_category: null,
};

interface RadarData {
  categories: string[];
  /** GovOrg: the product categories, with their translations. */
  category_options?: StandardScopeOption[];
  statuses: Status[];
  matrix: Record<string, Record<string, StandardRow[]>>;
  summary: { total: number; by_status: Record<string, number>; open_exceptions: number };
}

interface ExceptionRow {
  id: string;
  standard_id: string;
  card: { id: string; name: string } | null;
  /** What the waiver is limited to on a GovOrg workspace. */
  product?: { id: string; name: string } | null;
  product_version?: string | null;
  usage_role?: string | null;
  environment?: string | null;
  justification: string | null;
  compensating_controls: string | null;
  status: string;
  expiry_date: string | null;
  approver_id: string | null;
  created_by?: string | null;
  remediation_submitted_by?: string | null;
  remediation_evidence?: string | null;
  withdrawal_reason?: string | null;
  /** Card documents / files cited as remediation evidence (I-32). */
  remediation_evidence_refs?: { kind: "document" | "attachment"; id: string; name: string }[];
  /** True when evidence or reasons exist but this reader may not see them (I-33). */
  lifecycle_text_withheld?: boolean;
  /** How a verified remediation was confirmed: rule_check or attested (I-32). */
  remediation_verification_basis?: "rule_check" | "attested" | null;
  /** Still relying on its waiver past the expiry date (D-40: not resolved). */
  past_expiry?: boolean;
}

interface ScanViolation {
  card_id: string;
  card_name: string;
  card_type: string;
  standard_id: string;
  standard_name: string;
  standard_status: string;
  tech_category: { id: string; name: string } | null;
  via: string;
  component_name: string | null;
  waived: boolean;
  exception_id: string | null;
  exception_expiry: string | null;
}

interface ScanData {
  summary: {
    violations: number;
    waived: number;
    sunset_standards: number;
    prohibited_standards: number;
  };
  violations: ScanViolation[];
  /** The assessed population behind the scan; absent from an older server. */
  assessment?: ComplianceAssessment;
  /** GovOrg: every actual use and its result. */
  deployments?: TechnologyDeployment[];
  results?: Record<string, number>;
  can_record?: boolean;
}

const EXC_STATUS_COLOR: Record<string, "default" | "info" | "success" | "error" | "warning"> = {
  requested: "info",
  approved: "success",
  rejected: "error",
  expired: "warning",
  remediation_submitted: "info",
  remediated: "success",
  withdrawn: "default",
};

export default function TechnologyStandardsRadar() {
  const { t } = useTranslation(["reports", "common"]);
  const { user } = useAuthContext();
  const { can } = usePermissions(user);
  const govorg = isGovorg();
  const STATUSES: readonly string[] = govorg ? GOVORG_CLASSIFICATIONS : RADAR_STATUSES;
  const { label: scopeLabel } = useScopeLabels(govorg);
  const optionLabel = useOptionLabel();
  const [tab, setTab] = useState(0);
  const [scopes, setScopes] = useState<StandardScope[]>([]);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [radar, setRadar] = useState<RadarData | null>(null);
  const [exceptions, setExceptions] = useState<ExceptionRow[]>([]);
  const [scan, setScan] = useState<ScanData | null>(null);
  const [radarView, setRadarView] = useState<"chart" | "matrix">("chart");
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  // null = creating a new standard; otherwise the id being edited.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<StandardForm>(EMPTY_FORM);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [r, e, s] = await Promise.all([
        api.get<RadarData>("/tech-standards/radar"),
        api.get<ExceptionRow[]>("/tech-standards/exceptions"),
        api.get<ScanData>("/tech-standards/compliance-scan"),
      ]);
      setRadar(r);
      setExceptions(e);
      setScan(s);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const assessment = assessmentView(scan?.assessment);
  const unassessed = assessment.kind === "unassessed";

  const categories = govorg ? (radar?.categories ?? []) : CATEGORIES;
  const catLabel = (key: string) => {
    const option = radar?.category_options?.find((o) => o.key === key);
    return option ? optionLabel(option) : t(`techStandards.category.${key}`);
  };

  const openCreate = () => {
    setEditingId(null);
    setForm(govorg ? { ...EMPTY_FORM, status: "not_assessed" } : EMPTY_FORM);
    setScopes([]);
    setSaveError(null);
    setDialogOpen(true);
  };

  const openEdit = async (s: StandardRow) => {
    setSaveError(null);
    // The scopes first: saving replaces them, so the form never opens without.
    if (govorg) setScopes(await api.get<StandardScope[]>(`/tech-standards/${s.id}/scopes`));
    setEditingId(s.id);
    setForm({
      name: s.name,
      category: s.category,
      status: s.status,
      standard_body: s.standard_body || "",
      mandate: s.mandate || "recommended",
      review_date: s.review_date || "",
      spec_url: s.spec_url || "",
      trm_code: s.trm_code || "",
      tech_category: s.tech_category
        ? { id: s.tech_category.id, name: s.tech_category.name, type: s.tech_category.type }
        : null,
    });
    setDialogOpen(true);
  };

  const saveStandard = async () => {
    if (!form.name.trim()) return;
    const payload = {
      name: form.name,
      category: form.category,
      status: form.status,
      standard_body: form.standard_body.trim() || null,
      mandate: form.mandate,
      review_date: form.review_date || null,
      spec_url: form.spec_url.trim() || null,
      trm_code: form.trm_code.trim() || null,
      tech_category_id: form.tech_category?.id ?? null,
    };
    if (govorg) {
      setSaveError(null);
      try {
        let id = editingId;
        if (id) {
          await api.patch(`/tech-standards/${id}`, payload);
        } else {
          id = (await api.post<{ id: string }>("/tech-standards", payload)).id;
          // Kept if the scopes are refused, so a retry does not create it twice.
          setEditingId(id);
        }
        await api.put(`/tech-standards/${id}/scopes`, scopePayload(scopes));
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : String(err));
        return;
      }
    } else if (editingId) {
      await api.patch(`/tech-standards/${editingId}`, payload);
    } else {
      await api.post("/tech-standards", payload);
    }
    setDialogOpen(false);
    setEditingId(null);
    setForm(EMPTY_FORM);
    await load();
  };

  const deleteStandard = async (s: StandardRow) => {
    if (!window.confirm(t("techStandards.confirmDeleteStandard", { name: s.name }))) return;
    await api.delete(`/tech-standards/${s.id}`);
    setDialogOpen(false);
    setEditingId(null);
    await load();
  };

  if (loading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={{ maxWidth: 1300, mx: "auto", p: 2 }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 2 }}>
        <MaterialSymbol icon="radar" size={26} color={FORK_PALETTE.royalBlue} />
        <Typography variant="h5" sx={{ fontWeight: 700, flex: 1 }}>
          {t("techStandards.title")}
        </Typography>
        <Button
          variant="contained"
          startIcon={<MaterialSymbol icon="add" size={18} />}
          onClick={openCreate}
        >
          {t("techStandards.newStandard")}
        </Button>
      </Box>

      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }}>
        <Tab label={t("techStandards.radarTab")} />
        <Tab
          label={
            <Badge
              color="warning"
              badgeContent={exceptions.filter((e) => e.status === "requested").length}
            >
              <Box sx={{ pr: 1 }}>{t("techStandards.exceptionsTab")}</Box>
            </Badge>
          }
        />
        <Tab
          label={
            <Badge color="error" badgeContent={unassessed ? 0 : scan?.summary.violations || 0}>
              <Box sx={{ pr: 1 }}>{t("techStandards.complianceTab")}</Box>
            </Badge>
          }
        />
      </Tabs>

      {/* --- Radar / heatmap matrix --- */}
      {tab === 0 && radar && (
        <Box>
          <Box sx={{ display: "flex", gap: 1, mb: 2, flexWrap: "wrap", alignItems: "center" }}>
            {STATUSES.map((s) => (
              <Chip
                key={s}
                size="small"
                label={`${t(`techStandards.status.${s}`)}: ${radar.summary.by_status[s] || 0}`}
                sx={{ bgcolor: STATUS_COLOR[s], color: inkOn(STATUS_COLOR[s]) }}
              />
            ))}
            <Box sx={{ flex: 1 }} />
            <ToggleButtonGroup
              size="small"
              exclusive
              value={radarView}
              onChange={(_, v) => v && setRadarView(v)}
            >
              <ToggleButton value="chart">
                <Tooltip title={t("techStandards.viewRadar")}>
                  <MaterialSymbol icon="radar" size={18} />
                </Tooltip>
              </ToggleButton>
              <ToggleButton value="matrix">
                <Tooltip title={t("techStandards.viewMatrix")}>
                  <MaterialSymbol icon="grid_on" size={18} />
                </Tooltip>
              </ToggleButton>
            </ToggleButtonGroup>
          </Box>

          {radarView === "chart" ? (
            <Paper variant="outlined" sx={{ p: 2 }}>
              <TechRadarPolar
                matrix={radar.matrix}
                categories={categories}
                statuses={STATUSES}
                statusColor={STATUS_COLOR}
                catLabel={catLabel}
                statusLabel={(s) => t(`techStandards.status.${s}`)}
                onBlipClick={(b) => {
                  const std = radar.matrix
                    ? Object.values(radar.matrix)
                        .flatMap((byStatus) => Object.values(byStatus).flat())
                        .find((s) => s.id === b.id)
                    : undefined;
                  if (std) openEdit(std);
                }}
              />
            </Paper>
          ) : (
          <Paper variant="outlined" sx={{ overflowX: "auto" }}>
            <Table size="small" sx={{ minWidth: 900 }}>
              <TableHead>
                <TableRow>
                  <TableCell sx={{ fontWeight: 700 }}>{t("techStandards.category")}</TableCell>
                  {STATUSES.map((s) => (
                    <TableCell key={s} sx={{ fontWeight: 700 }}>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                        <Box
                          sx={{
                            width: 10,
                            height: 10,
                            borderRadius: "50%",
                            bgcolor: STATUS_COLOR[s],
                          }}
                        />
                        {t(`techStandards.status.${s}`)}
                      </Box>
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {categories.map((cat) => (
                  <TableRow key={cat}>
                    <TableCell sx={{ fontWeight: 600, verticalAlign: "top" }}>
                      {catLabel(cat)}
                    </TableCell>
                    {STATUSES.map((s) => (
                      <TableCell key={s} sx={{ verticalAlign: "top" }}>
                        <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
                          {(radar.matrix[cat]?.[s] || []).map((std) => (
                            <Badge
                              key={std.id}
                              color="warning"
                              badgeContent={std.open_exceptions || 0}
                              overlap="rectangular"
                            >
                              <Chip
                                size="small"
                                variant="outlined"
                                label={std.name}
                                onClick={() => openEdit(std)}
                                sx={{ borderColor: STATUS_COLOR[s], cursor: "pointer" }}
                              />
                            </Badge>
                          ))}
                        </Box>
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Paper>
          )}
        </Box>
      )}

      {/* --- Exception register --- */}
      {tab === 1 && (
        <Paper variant="outlined">
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>{t("techStandards.colCard")}</TableCell>
                <TableCell>{t("techStandards.colJustification")}</TableCell>
                <TableCell>{t("techStandards.colControls")}</TableCell>
                <TableCell>{t("techStandards.colExpiry")}</TableCell>
                <TableCell>{t("techStandards.colStatus")}</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {exceptions.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} align="center" sx={{ py: 4, color: "text.secondary" }}>
                    {t("techStandards.noExceptions")}
                  </TableCell>
                </TableRow>
              ) : (
                exceptions.map((e) => (
                  <TableRow key={e.id} hover>
                    <TableCell>
                      {e.card ? (
                        <Box
                          component="a"
                          href={`/cards/${e.card.id}`}
                          sx={{ color: "primary.main", textDecoration: "none" }}
                        >
                          {e.card.name}
                        </Box>
                      ) : (
                        "—"
                      )}
                      {govorg && (
                        <Typography variant="caption" color="text.secondary" component="div">
                          {[
                            [e.product?.name, e.product_version].filter(Boolean).join(" "),
                            scopeLabel("usage_roles", e.usage_role ?? null),
                            scopeLabel("environments", e.environment ?? null),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>{e.justification || "—"}</TableCell>
                    <TableCell>{e.compensating_controls || "—"}</TableCell>
                    <TableCell>{e.expiry_date || "—"}</TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={t(`techStandards.excStatus.${e.status}`, e.status)}
                        color={EXC_STATUS_COLOR[e.status] || "default"}
                      />
                      {e.status === "remediation_submitted" && e.past_expiry && (
                        <Chip
                          size="small"
                          sx={{ ml: 0.5 }}
                          color="warning"
                          label={t("techStandards.excStatus.expired")}
                        />
                      )}
                    </TableCell>
                    <TableCell align="right">
                      <ExceptionLifecycleActions
                        exception={e}
                        userId={user?.id ?? null}
                        can={can}
                        onChanged={load}
                      />
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </Paper>
      )}

      {/* --- Standards-compliance scan --- */}
      {tab === 2 && scan && govorg && (
        <DeploymentCompliance
          deployments={scan.deployments ?? []}
          results={scan.results ?? {}}
          assessment={scan.assessment}
          canRequest={can("tech_standards.manage")}
          canRecord={scan.can_record ?? false}
          onChanged={load}
        />
      )}
      {tab === 2 && scan && !govorg && (
        <Box>
          {assessment.kind === "unassessed" && (
            <Alert severity="info" sx={{ mb: 2 }} data-testid="compliance-unassessed">
              {t("techStandards.scanNotAssessedHelp")}
              {assessment.reasonCode && (
                <Box component="span" sx={{ display: "block" }}>
                  {t(`common:dashboard.executive.reason.${assessment.reasonCode}`, {
                    defaultValue: assessment.reasonCode,
                  })}
                </Box>
              )}
            </Alert>
          )}
          <Box sx={{ display: "flex", gap: 1, mb: 2, flexWrap: "wrap" }}>
            {unassessed ? (
              <Chip size="small" label={t("techStandards.scanNotAssessed")} />
            ) : (
              <Chip
                size="small"
                color={scan.summary.violations > 0 ? "error" : "success"}
                label={`${t("techStandards.scanViolations")}: ${scan.summary.violations}`}
              />
            )}
            {assessment.kind === "assessed" && (
              <Chip
                size="small"
                variant="outlined"
                data-testid="compliance-coverage"
                label={t("techStandards.scanAssessedCoverage", {
                  assessed: assessment.assessed,
                  population: assessment.population,
                  pct: assessment.coveragePct ?? "—",
                })}
              />
            )}
            <Chip
              size="small"
              label={`${t("techStandards.scanWaived")}: ${scan.summary.waived}`}
            />
            <Chip
              size="small"
              variant="outlined"
              label={`${t("techStandards.status.sunset")}: ${scan.summary.sunset_standards}`}
            />
            <Chip
              size="small"
              variant="outlined"
              label={`${t("techStandards.status.prohibited")}: ${scan.summary.prohibited_standards}`}
            />
          </Box>
          <Paper variant="outlined" sx={{ overflowX: "auto" }}>
            <Table size="small" sx={{ minWidth: 800 }}>
              <TableHead>
                <TableRow>
                  <TableCell>{t("techStandards.colCard")}</TableCell>
                  <TableCell>{t("techStandards.scanColStandard")}</TableCell>
                  <TableCell>{t("techStandards.scanColCategory")}</TableCell>
                  <TableCell>{t("techStandards.scanColVia")}</TableCell>
                  <TableCell>{t("techStandards.colStatus")}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {scan.violations.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} align="center" sx={{ py: 4, color: "text.secondary" }}>
                      {unassessed ? t("techStandards.scanNothingAssessed") : t("techStandards.scanClean")}
                    </TableCell>
                  </TableRow>
                ) : (
                  scan.violations.map((v) => (
                    <TableRow key={`${v.card_id}-${v.standard_id}`} hover>
                      <TableCell>
                        <Box
                          component="a"
                          href={`/cards/${v.card_id}`}
                          sx={{ color: "primary.main", textDecoration: "none" }}
                        >
                          {v.card_name}
                        </Box>
                      </TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={v.standard_name}
                          sx={{
                            bgcolor: STATUS_COLOR[v.standard_status],
                            color: FORK_PALETTE.white,
                          }}
                        />
                      </TableCell>
                      <TableCell>{v.tech_category?.name || "—"}</TableCell>
                      <TableCell>
                        {v.via === "application"
                          ? t("techStandards.scanViaApp", { component: v.component_name })
                          : t("techStandards.scanViaComponent")}
                      </TableCell>
                      <TableCell>
                        {v.waived ? (
                          <Chip
                            size="small"
                            color="success"
                            label={
                              v.exception_expiry
                                ? t("techStandards.scanWaivedUntil", { date: v.exception_expiry })
                                : t("techStandards.scanWaivedLabel")
                            }
                          />
                        ) : (
                          <Chip size="small" color="error" label={t("techStandards.scanViolation")} />
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </Paper>
        </Box>
      )}

      {/* Create / edit standard dialog */}
      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} fullWidth maxWidth={govorg ? "md" : "sm"}>
        <DialogTitle>
          {editingId ? t("techStandards.editStandard") : t("techStandards.newStandard")}
        </DialogTitle>
        <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 2, pt: 1 }}>
          {saveError && <Alert severity="error">{saveError}</Alert>}
          <TextField
            autoFocus
            label={t("techStandards.name")}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            fullWidth
          />
          {/* On a GovOrg workspace the scope says which category it is. */}
          {!govorg && (
            <TextField
              select
              label={t("techStandards.category")}
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value as Category })}
            >
              {CATEGORIES.map((c) => (
                <MenuItem key={c} value={c}>
                  {t(`techStandards.category.${c}`)}
                </MenuItem>
              ))}
            </TextField>
          )}
          <TextField
            select
            label={t(govorg ? "techStandards.use.classification" : "techStandards.status")}
            value={form.status}
            onChange={(e) => setForm({ ...form, status: e.target.value as Status })}
          >
            {STATUSES.map((s) => (
              <MenuItem key={s} value={s}>
                {t(`techStandards.status.${s}`)}
              </MenuItem>
            ))}
          </TextField>
          {/* NORA TRM metadata (noraPlan.md WP1.3) */}
          <TextField
            select
            label={t("techStandards.mandate")}
            value={form.mandate}
            onChange={(e) => setForm({ ...form, mandate: e.target.value as Mandate })}
          >
            {MANDATES.map((m) => (
              <MenuItem key={m} value={m}>
                {t(`techStandards.mandateLevel.${m}`)}
              </MenuItem>
            ))}
          </TextField>
          <Box sx={{ display: "flex", gap: 2 }}>
            <TextField
              label={t("techStandards.trmCode")}
              value={form.trm_code}
              onChange={(e) => setForm({ ...form, trm_code: e.target.value })}
              sx={{ flex: 1 }}
            />
            <TextField
              label={t("techStandards.standardBody")}
              value={form.standard_body}
              onChange={(e) => setForm({ ...form, standard_body: e.target.value })}
              sx={{ flex: 2 }}
            />
          </Box>
          {!govorg && (
            <CardPicker
              types={categoryTypeKey()}
              value={form.tech_category}
              onChange={(v) => setForm({ ...form, tech_category: v })}
              label={t("techStandards.trmCategory")}
              enabled={dialogOpen}
            />
          )}
          <Box sx={{ display: "flex", gap: 2 }}>
            <TextField
              type="date"
              label={t("techStandards.reviewDate")}
              value={form.review_date}
              onChange={(e) => setForm({ ...form, review_date: e.target.value })}
              sx={{ flex: 1 }}
            />
            <TextField
              label={t("techStandards.specUrl")}
              value={form.spec_url}
              onChange={(e) => setForm({ ...form, spec_url: e.target.value })}
              sx={{ flex: 2 }}
            />
          </Box>
          {govorg && (
            <StandardScopeEditor
              scopes={scopes}
              onChange={setScopes}
              readOnly={!can("tech_standards.manage")}
            />
          )}
        </DialogContent>
        <DialogActions sx={{ justifyContent: editingId ? "space-between" : "flex-end" }}>
          {editingId && (
            <Button
              color="error"
              startIcon={<MaterialSymbol icon="delete" size={18} />}
              onClick={() => {
                const found = radar
                  ? Object.values(radar.matrix)
                      .flatMap((byStatus) => Object.values(byStatus).flat())
                      .find((s) => s.id === editingId)
                  : undefined;
                if (found) deleteStandard(found);
              }}
            >
              {t("common:actions.delete")}
            </Button>
          )}
          <Box sx={{ display: "flex", gap: 1 }}>
            <Button onClick={() => setDialogOpen(false)}>{t("common:actions.cancel")}</Button>
            <Button variant="contained" onClick={saveStandard}>
              {editingId ? t("common:actions.save") : t("common:actions.create")}
            </Button>
          </Box>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
