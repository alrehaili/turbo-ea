/** The assessments, each opened from its name or its row. */
import { useState } from "react";
import { Link as RouterLink, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import LinearProgress from "@mui/material/LinearProgress";
import Link from "@mui/material/Link";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useCurrency } from "@/hooks/useCurrency";
import AssessmentDialog from "./AssessmentDialog";
import { assessmentPath, type AssessmentSummary } from "./types";
import { useRationalizationError } from "./useRationalizationText";

export default function AssessmentList({ canManage, showCosts }: { canManage: boolean; showCosts: boolean }) {
  const { t } = useTranslation("reports");
  const { fmtShort } = useCurrency();
  const navigate = useNavigate();
  const errorText = useRationalizationError();
  const { data, loading, error } = useApiQuery<AssessmentSummary[]>("/rationalization/assessments");
  const [creating, setCreating] = useState(false);

  return (
    <>
      {canManage && (
        <Box sx={{ display: "flex", justifyContent: "flex-end", mb: 2 }}>
          <Button variant="contained" startIcon={<MaterialSymbol icon="add" size={18} />} onClick={() => setCreating(true)}>
            {t("rationalization.newAssessment")}
          </Button>
        </Box>
      )}
      {loading && <LinearProgress sx={{ mb: 2 }} />}
      {error && <Alert severity="error">{errorText(error)}</Alert>}
      {data?.length === 0 && (
        <Box sx={{ textAlign: "center", py: 8, color: "text.secondary" }}>
          <MaterialSymbol icon="recycling" size={48} />
          <Typography sx={{ mt: 2 }}>{t("rationalization.emptyState")}</Typography>
        </Box>
      )}
      {data?.map((a) => (
        <Paper
          key={a.id}
          variant="outlined"
          sx={{ p: 2, mb: 1.5, cursor: "pointer", display: "flex", alignItems: "center", gap: 2, "&:hover": { bgcolor: "action.hover" } }}
          onClick={() => navigate(assessmentPath(a.id))}
        >
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Link
              component={RouterLink}
              to={assessmentPath(a.id)}
              onClick={(e) => e.stopPropagation()}
              color="text.primary"
              underline="hover"
              variant="subtitle1"
              dir="auto"
              sx={{ fontWeight: 600, display: "inline-block", overflowWrap: "anywhere" }}
            >
              {a.name}
            </Link>
            <Typography variant="caption" color="text.secondary" component="div">
              {t("rationalization.appsAssessed", { count: a.decision_count })} · {t("rationalization.plannedSavings")}:{" "}
              {a.planned_savings_total === null ? t("govorg.time.costHidden") : fmtShort(a.planned_savings_total)}
            </Typography>
          </Box>
          <Chip size="small" label={t(`rationalization.status.${a.status}`)} />
          <MaterialSymbol icon="chevron_right" mirrorInRtl size={20} />
        </Paper>
      ))}
      <AssessmentDialog
        open={creating}
        showCosts={showCosts}
        onClose={() => setCreating(false)}
        onSaved={(id) => {
          setCreating(false);
          navigate(assessmentPath(id));
        }}
      />
    </>
  );
}
