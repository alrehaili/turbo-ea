import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import Link from "@mui/material/Link";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useDateFormat } from "@/hooks/useDateFormat";
import type { ImplementationQueueItem } from "@/types";

/**
 * Approved decisions still waiting for an implementation plan (fix plan
 * Part 06): `GET /decisions/implementation-queue`. A decision approved before
 * dispositions existed is listed as "not yet assessed"; one recorded as
 * needing no implementation never is. Renders nothing while loading, when the
 * queue is empty, or when the reader may view neither kind of decision.
 */
export default function ImplementationQueue({ refetchKey }: { refetchKey?: number }) {
  const { t } = useTranslation("delivery");
  const { formatDate } = useDateFormat();
  const { data, error } = useApiQuery<{ items: ImplementationQueueItem[] }>(
    "/decisions/implementation-queue",
    { refetchKey },
  );
  if (error && (error as { status?: number }).status !== 403) {
    return <Alert severity="error">{t("implementationQueue.loadFailed")}</Alert>;
  }
  const items = data?.items ?? [];
  if (items.length === 0) return null;
  return (
    <Paper variant="outlined" sx={{ p: 2, mb: 3 }} data-testid="implementation-queue">
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1 }}>
        <MaterialSymbol icon="pending_actions" size={20} />
        <Typography variant="subtitle1" sx={{ fontWeight: 700, flex: 1 }}>
          {t("implementationQueue.title", { count: items.length })}
        </Typography>
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        {t("implementationQueue.help")}
      </Typography>
      {items.map((i) => (
        <Box
          key={`${i.kind}:${i.id}`}
          sx={{ display: "flex", alignItems: "center", gap: 1, py: 0.5, flexWrap: "wrap" }}
        >
          <Chip size="small" variant="outlined" label={t(`implementationQueue.kind.${i.kind}`)} />
          <Link component={RouterLink} to={i.link} sx={{ flex: 1, minWidth: 0 }}>
            {i.reference && `${i.reference} — `}
            <bdi>{i.title}</bdi>
          </Link>
          <Chip
            size="small"
            color={i.disposition === "not_assessed" ? "warning" : "default"}
            label={t(`implementationQueue.disposition.${i.disposition}`)}
          />
          {i.approved_at && (
            <Typography variant="caption" color="text.secondary">
              {t("implementationQueue.approvedOn", { date: formatDate(i.approved_at) })}
            </Typography>
          )}
          {i.overdue && <Chip size="small" color="error" label={t("decisionImplementation.overdue")} />}
        </Box>
      ))}
    </Paper>
  );
}
