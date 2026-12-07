/**
 * One requirement followed end to end (fix plan Part 12):
 * requirement → decision (+ implementation) → initiative → milestones → benefits,
 * with the next action. Each artefact keeps its own status; a section the
 * reader may not view says so instead of reading as empty.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Typography from "@mui/material/Typography";
import { api } from "@/api/client";
import { useApiQuery } from "@/hooks/useApiQuery";

interface Journey {
  requirement: {
    title: string;
    status: string;
    decision_route: string | null;
    expected_outcome: string | null;
    sponsor_display_name: string | null;
  };
  decisions: {
    kind: "adr" | "arb";
    id: string;
    reference: string | null;
    title: string;
    status: string;
    implementation: { disposition: string | null; status: string } | null;
  }[];
  withheld_decisions: number;
  initiative: { id: string; name: string } | null;
  initiative_withheld: boolean;
  milestones: { id: string; label: string; target_date: string }[] | null;
  benefits: { id: string; title: string; status: string; via: string[] }[] | null;
  next_action: string;
}

function Step({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Box sx={{ mb: 2 }}>
      <Typography variant="subtitle2">{title}</Typography>
      <Box sx={{ pl: 1 }}>{children}</Box>
    </Box>
  );
}

export default function RequirementJourneyDialog({
  requirementId,
  canManage,
  onClose,
}: {
  requirementId: string | null;
  canManage: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation(["nav", "common"]);
  const [nonce, setNonce] = useState(0);
  const [actionError, setActionError] = useState("");
  const { data, loading, error } = useApiQuery<Journey>(
    requirementId ? `/ea-requirements/${requirementId}/journey` : null,
    { refetchKey: nonce },
  );
  const none = (
    <Typography variant="body2" color="text.secondary">
      {t("noraProgram.journey.none")}
    </Typography>
  );
  const withheld = (
    <Typography variant="body2" color="text.secondary">
      {t("noraProgram.journey.withheld")}
    </Typography>
  );

  const raiseReview = async () => {
    setActionError("");
    try {
      await api.post(`/ea-requirements/${requirementId}/raise-review`, {});
      setNonce((n) => n + 1);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Dialog open={!!requirementId} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{t("noraProgram.journey.title")}</DialogTitle>
      <DialogContent>
        {loading && <CircularProgress size={20} />}
        {error && <Alert severity="error">{t("noraProgram.journey.loadFailed")}</Alert>}
        {actionError && <Alert severity="error">{actionError}</Alert>}
        {data && (
          <>
            <Alert severity="info" variant="outlined" sx={{ mb: 2 }}>
              {t(`noraProgram.journey.next.${data.next_action}`)}
            </Alert>
            <Step title={t("noraProgram.journey.request")}>
              <Typography variant="body2">
                {data.requirement.title} ·{" "}
                {t(`noraProgram.requirements.status.${data.requirement.status}`)}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {t("noraProgram.journey.sponsor")}:{" "}
                {data.requirement.sponsor_display_name ?? "—"} ·{" "}
                {t("noraProgram.journey.route")}:{" "}
                {data.requirement.decision_route
                  ? t(`noraProgram.journey.routes.${data.requirement.decision_route}`)
                  : "—"}
              </Typography>
              {data.requirement.expected_outcome && (
                <Typography variant="body2">{data.requirement.expected_outcome}</Typography>
              )}
            </Step>
            <Step title={t("noraProgram.journey.decision")}>
              {data.decisions.length === 0 && data.withheld_decisions === 0 && none}
              {data.decisions.map((d) => (
                <Box key={d.id} sx={{ display: "flex", gap: 1, alignItems: "center" }}>
                  <Chip size="small" label={d.kind.toUpperCase()} />
                  <Typography variant="body2">
                    {d.reference ? `${d.reference} ` : ""}
                    {d.title} · {d.status}
                    {d.implementation &&
                      ` · ${t("noraProgram.journey.implementation")}: ${d.implementation.status}`}
                  </Typography>
                </Box>
              ))}
              {data.withheld_decisions > 0 &&
                t("noraProgram.journey.decisionsWithheld", { count: data.withheld_decisions })}
              {canManage && data.decisions.length === 0 && (
                <Button size="small" sx={{ mt: 1 }} onClick={raiseReview}>
                  {t("noraProgram.journey.raiseReview")}
                </Button>
              )}
            </Step>
            <Step title={t("noraProgram.journey.initiative")}>
              {data.initiative ? (
                <Typography variant="body2">{data.initiative.name}</Typography>
              ) : data.initiative_withheld ? (
                withheld
              ) : (
                none
              )}
            </Step>
            <Step title={t("noraProgram.journey.milestones")}>
              {data.milestones === null
                ? withheld
                : data.milestones.length === 0
                  ? none
                  : data.milestones.map((m) => (
                      <Typography key={m.id} variant="body2">
                        {m.target_date} · {m.label}
                      </Typography>
                    ))}
            </Step>
            <Step title={t("noraProgram.journey.benefits")}>
              {data.benefits === null
                ? withheld
                : data.benefits.length === 0
                  ? none
                  : data.benefits.map((b) => (
                      <Typography key={b.id} variant="body2">
                        {b.title} · {b.status} ·{" "}
                        {b.via.map((v) => t(`noraProgram.journey.via.${v}`)).join(", ")}
                      </Typography>
                    ))}
            </Step>
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("common:actions.close")}</Button>
      </DialogActions>
    </Dialog>
  );
}
