/**
 * Read-only conformance of the active policy version (fix plan Part 08).
 *
 * Each rule shows its own denominator; nothing is combined into one overall
 * percentage, and completeness scores are not affected. Rules naming a card
 * type, field or relation type this install does not have read "not
 * applicable", never failed.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import Button from "@mui/material/Button";
import { hasPermission } from "@/components/RequirePermission";
import { useAuthContext } from "@/hooks/AuthContext";
import ConformancePolicyDialog from "./ConformancePolicyDialog";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { useApiQuery } from "@/hooks/useApiQuery";
import {
  useFieldLabel,
  useRelationLabel,
  useTypeLabel,
} from "@/hooks/useResolveLabel";
import { useMetamodel } from "@/hooks/useMetamodel";

interface RuleResult {
  id: string;
  card_type: string;
  kind: string;
  field: string | null;
  relation_type: string | null;
  max_age_days: number | null;
  card_type_built_in: boolean | null;
  status: "evaluated" | "not_applicable";
  reason: string | null;
  total: number;
  passed: number;
  failed: number;
}

interface ConformanceReport {
  policy: { version: number; name: string; effective_from: string | null };
  assessed_at: string;
  rules: RuleResult[];
}

export default function ConformancePanel() {
  const { t } = useTranslation(["reports", "common"]);
  const typeLabel = useTypeLabel();
  const fieldLabel = useFieldLabel();
  const { getType, relationTypes } = useMetamodel();
  const relLabel = useRelationLabel();
  /** A rule's field by its label: the card's own description, else the type's field. */
  const labelOfField = (typeKey: string, key: string | null): string => {
    if (!key) return "";
    if (key === "description") return t("common:labels.description");
    for (const section of getType(typeKey)?.fields_schema ?? []) {
      const field = section.fields?.find((f) => f.key === key);
      if (field) return fieldLabel(field) || key;
    }
    return key;
  };
  const { user } = useAuthContext();
  const canManage = hasPermission(user?.permissions, "admin.metamodel");
  const [adminOpen, setAdminOpen] = useState(false);
  const [nonce, setNonce] = useState(0);
  const { data, loading, error } = useApiQuery<ConformanceReport>(
    "/conformance/report",
    {
      refetchKey: nonce,
    },
  );
  const adminDialog = canManage ? (
    <ConformancePolicyDialog
      open={adminOpen}
      onClose={() => setAdminOpen(false)}
      onChanged={() => setNonce((n) => n + 1)}
    />
  ) : null;
  const adminButton = canManage ? (
    <Button size="small" onClick={() => setAdminOpen(true)}>
      {t("conformance.admin.open")}
    </Button>
  ) : null;

  if (loading) return <CircularProgress size={20} />;
  if (error || !data) {
    return (
      <Alert
        severity="info"
        variant="outlined"
        sx={{ mb: 3 }}
        action={adminButton}
      >
        {t("conformance.unavailable")}
        {adminDialog}
      </Alert>
    );
  }
  return (
    <Box sx={{ mb: 3 }} data-testid="conformance-panel">
      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <Typography variant="h6" sx={{ flex: 1 }}>
          {t("conformance.title", {
            name: data.policy.name,
            version: data.policy.version,
          })}
        </Typography>
        {adminButton}
      </Box>
      {adminDialog}
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        {t("conformance.hint", { date: data.assessed_at.slice(0, 10) })}
      </Typography>
      <Box sx={{ overflowX: "auto" }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>{t("conformance.cardType")}</TableCell>
              <TableCell>{t("conformance.rule")}</TableCell>
              <TableCell align="right">{t("conformance.result")}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {data.rules.map((r) => (
              <TableRow key={r.id}>
                <TableCell>
                  {getType(r.card_type)
                    ? typeLabel(getType(r.card_type))
                    : r.card_type}
                  {r.card_type_built_in === false && (
                    <Chip
                      size="small"
                      sx={{ ml: 1 }}
                      label={t("conformance.extension")}
                    />
                  )}
                </TableCell>
                <TableCell>
                  {t(`conformance.kind.${r.kind}`, {
                    field: labelOfField(r.card_type, r.field),
                    relation: r.relation_type
                      ? relLabel(
                          relationTypes.find(
                            (rt) => rt.key === r.relation_type,
                          ),
                        ) || r.relation_type
                      : "",
                    days: r.max_age_days ?? 0,
                  })}
                </TableCell>
                <TableCell align="right">
                  {r.status === "not_applicable"
                    ? t(
                        `conformance.notApplicable.${r.reason ?? "card_type_absent"}`,
                      )
                    : t("conformance.passed", {
                        passed: r.passed,
                        total: r.total,
                      })}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
    </Box>
  );
}
