/**
 * Governance of projects: two settings that are never one. The activation says
 * whether this installation applies the connected workflow; the effective date
 * says from when EA governance applies in the organization. Each change keeps
 * its date, person and reason.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import { api } from "@/api/client";
import MaterialSymbol from "@/components/MaterialSymbol";
import ActionDialog, { type Action } from "@/features/govorg-reports/ActionDialog";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useDateFormat } from "@/hooks/useDateFormat";
import { isGovorg } from "@/lib/semantics";

const PATH = "/settings/project-governance";
interface Change {
  at: string;
  by: string | null;
  reason: string | null;
}
interface ProjectGovernance {
  available: boolean;
  active: boolean;
  activation_history: (Change & { active: boolean })[];
  effective_date: string | null;
  basis: string | null;
  effective_date_history: (Change & { date: string | null; basis: string | null })[];
  /** Roles that hold the board decision by name; without one it cannot be switched on. */
  decision_roles: string[];
}

export default function ProjectGovernanceSetting({ onSaved }: { onSaved: (message: string) => void }) {
  const { t } = useTranslation(["admin", "common"]);
  const { formatDate, formatDateTime } = useDateFormat();
  const { data, error, refetch } = useApiQuery<ProjectGovernance>(isGovorg() ? PATH : null);
  const [action, setAction] = useState<Action | null>(null);
  if (!isGovorg()) return null;
  if (error) return <Alert severity="error">{error.message}</Alert>;
  if (!data) return null;
  const k = (key: string, options?: Record<string, unknown>) => t(`settings.projectGovernance.${key}`, options);
  const reason = { key: "reason", label: k("reason"), kind: "long" as const, required: true };

  const activation: Action = {
    title: k(data.active ? "deactivate" : "activate"),
    help: k(data.active ? "deactivateHelp" : "activateHelp"),
    confirm: k(data.active ? "deactivate" : "activate"),
    fields: [reason],
    run: (v) => api.patch(`${PATH}/activation`, { active: !data.active, reason: v.reason }),
  };
  const formalDate: Action = {
    title: k("changeDate"),
    help: k("changeDateHelp"),
    fields: [
      { key: "effective_date", label: k("effectiveDate"), kind: "date", initial: data.effective_date ?? "" },
      { key: "basis", label: k("basis"), kind: "text", initial: data.basis ?? "", help: k("basisHelp") },
      reason,
    ],
    run: (v) => api.patch(`${PATH}/effective-date`, v),
  };
  const history = (rows: { change: Change; what: string }[]) =>
    rows.length > 0 && (
      <Box sx={{ mt: 1 }}>
        {[...rows].reverse().map(({ change, what }, i) => (
          <Typography key={i} variant="caption" color="text.secondary" component="div" dir="auto">
            {formatDateTime(change.at)} · {what} · {change.by ?? "—"} · {change.reason}
          </Typography>
        ))}
      </Box>
    );

  return (
    <Paper sx={{ p: 3, mb: 3 }} data-testid="project-governance">
      <Box sx={{ display: "flex", alignItems: "center", mb: 1, gap: 1 }}>
        <MaterialSymbol icon="gavel" size={22} />
        <Typography variant="h6" fontWeight={600}>
          {k("title")}
        </Typography>
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {k("description")}
      </Typography>

      <Box data-testid="governance-activation" sx={{ mb: 3 }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
          <Typography variant="subtitle2">{k("activation")}</Typography>
          <Chip size="small" color={data.active ? "success" : "default"} label={k(data.active ? "active" : "inactive")} />
          <Button
            size="small"
            disabled={!data.active && data.decision_roles.length === 0}
            onClick={() => setAction(activation)}
          >
            {k(data.active ? "deactivate" : "activate")}
          </Button>
        </Box>
        <Typography variant="body2" color="text.secondary">
          {data.decision_roles.length > 0
            ? k("decisionRoles", { roles: data.decision_roles.join(", ") })
            : k("noDecisionRole")}
        </Typography>
        {history(data.activation_history.map((c) => ({ change: c, what: k(c.active ? "active" : "inactive") })))}
      </Box>

      <Box data-testid="governance-effective-date">
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
          <Typography variant="subtitle2">{k("effectiveDate")}</Typography>
          <Typography variant="body2">
            {data.effective_date ? `${formatDate(data.effective_date)} · ${data.basis}` : k("noDate")}
          </Typography>
          <Button size="small" onClick={() => setAction(formalDate)}>
            {k("changeDate")}
          </Button>
        </Box>
        <Typography variant="body2" color="text.secondary">
          {k("effectiveDateHelp")}
        </Typography>
        {history(
          data.effective_date_history.map((c) => ({
            change: c,
            what: c.date ? `${formatDate(c.date)} · ${c.basis}` : k("noDate"),
          })),
        )}
      </Box>
      {action && (
        <ActionDialog
          action={action}
          onClose={() => setAction(null)}
          onDone={() => {
            refetch();
            onSaved(k("saved"));
          }}
        />
      )}
    </Paper>
  );
}
