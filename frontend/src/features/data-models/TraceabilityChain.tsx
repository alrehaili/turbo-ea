/**
 * Where one element stands between business and implementation: the inventory
 * card, the concept, the logical entity and the tables, always in that order.
 * It shows what people recorded and links straight to each element; a level
 * with nothing recorded says so, and none is required.
 */
import { Link as RouterLink } from "react-router";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import LinearProgress from "@mui/material/LinearProgress";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useApiQuery } from "@/hooks/useApiQuery";
import type { DmModelSummary, DmTrace, DmTraceCell } from "@/types";
import { elementPath } from "./elementLink";
import { MODEL_KIND_ICON, MODEL_KINDS } from "./modelKind";

interface Props {
  /** Absent: nothing to read (a published revision, a preview). */
  modelId?: string;
  revision: number;
  kind: DmModelSummary["kind"];
  entityId: string;
  entityName: string;
  cards: { id: string; name: string }[];
}

export default function TraceabilityChain({ modelId, revision, kind, entityId, entityName, cards }: Props) {
  const { t } = useTranslation("diagrams");
  const trace = useApiQuery<DmTrace>(modelId ? `/data-models/${modelId}/trace` : null, { refetchKey: revision });
  const rows = (trace.data?.rows ?? []).filter((r) => r[kind]?.entity_id === entityId);
  const cellsAt = (level: DmModelSummary["kind"]): DmTraceCell[] => {
    const seen = new Map<string, DmTraceCell>();
    for (const row of rows) {
      const cell = row[level];
      if (cell) seen.set(`${cell.model.id}:${cell.entity_id}`, cell);
    }
    return [...seen.values()];
  };
  const none = (
    <Typography variant="body2" color="text.secondary">
      {t("dataModels.trace.none")}
    </Typography>
  );

  const step = (id: string, icon: string, label: string, body: React.ReactNode, here: boolean, last = false) => (
    <Stack key={id} component="li" direction="row" spacing={1.25} aria-current={here ? "step" : undefined}>
      <Stack alignItems="center" sx={{ flexShrink: 0 }}>
        <Box
          aria-hidden
          sx={{
            width: 28,
            height: 28,
            borderRadius: "50%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            border: 1,
            borderColor: here ? "primary.main" : "divider",
            bgcolor: here ? "primary.main" : "background.paper",
            color: here ? "primary.contrastText" : "text.secondary",
          }}
        >
          <MaterialSymbol icon={icon} size={16} />
        </Box>
        {!last && <Box sx={{ width: "2px", flex: 1, minHeight: 12, bgcolor: "divider" }} />}
      </Stack>
      <Box sx={{ minWidth: 0, flex: 1, pb: last ? 0 : 1.5 }}>
        <Typography variant="caption" color="text.secondary" component="div">
          {label}
        </Typography>
        {body}
      </Box>
    </Stack>
  );

  return (
    <Box data-testid="dm-trace-chain">
      {trace.loading && !trace.data && <LinearProgress />}
      <Box component="ol" aria-label={t("dataModels.trace.chain")} sx={{ listStyle: "none", m: 0, p: 0 }}>
        {step(
          "inventory",
          "inventory_2",
          t("dataModels.trace.inventory"),
          cards.length
            ? cards.map((c) => (
                <Typography key={c.id} variant="body2" noWrap>
                  <Link component={RouterLink} to={`/cards/${c.id}`} dir="auto">
                    {c.name}
                  </Link>
                </Typography>
              ))
            : none,
          false,
        )}
        {MODEL_KINDS.map((level, index) => {
          const last = index === MODEL_KINDS.length - 1;
          const label = t(`dataModels.kind.${level}`);
          if (level === kind) {
            return step(
              level,
              MODEL_KIND_ICON[level],
              label,
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                <bdi>{entityName}</bdi> · {t("dataModels.trace.here")}
              </Typography>,
              true,
              last,
            );
          }
          const cells = cellsAt(level);
          return step(
            level,
            MODEL_KIND_ICON[level],
            label,
            cells.length
              ? cells.map((c) => (
                  <Box key={`${c.model.id}:${c.entity_id}`} sx={{ mb: 0.5 }}>
                    <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>
                      <Link component={RouterLink} to={elementPath(c.model.id, c.entity_id, c.pinned_revision)} dir="auto">
                        {c.namespace ? `${c.namespace}.` : ""}
                        {c.name ?? t("dataModels.setup.missingEntity")}
                      </Link>{" "}
                      · <bdi>{c.model.name}</bdi>
                      {c.model.state === "observed" && ` · ${t("dataModels.reverse.observed")}`}
                    </Typography>
                    {c.issue && (
                      <Typography variant="caption" color="error" component="div">
                        {t(`dataModels.cardLink.trace.issue.${c.issue}`, { n: c.latest_revision })}
                      </Typography>
                    )}
                  </Box>
                ))
              : none,
            false,
            last,
          );
        })}
      </Box>
      <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1 }}>
        {t(trace.data?.truncated ? "dataModels.trace.truncated" : "dataModels.trace.help")}
      </Typography>
    </Box>
  );
}
