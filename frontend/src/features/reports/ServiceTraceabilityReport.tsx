/**
 * ServiceTraceabilityReport — "how is this service delivered": the cards it is
 * linked to and what it depends on within two relation hops, grouped by EA
 * layer. Each card says by which recorded path it is there. Owners, projects
 * and other context stand apart from the dependencies.
 *
 * [FORK FEATURE] — noraPlan.md WP3.4.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useSearchParams } from "react-router";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Link from "@mui/material/Link";
import Paper from "@mui/material/Paper";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import CardPicker, { type CardOption } from "@/components/CardPicker";
import MaterialSymbol from "@/components/MaterialSymbol";
import { usePathText } from "@/features/govorg-reports/PathLinks";
import type { CardRef } from "@/features/govorg-reports/types";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useCategoryLabel, useTypeLabel } from "@/hooks/useResolveLabel";
import { useCardTypeCategories } from "@/hooks/useCardTypeCategories";
import { useMetamodel } from "@/hooks/useMetamodel";
import { LAYER_COLORS } from "@/theme";
import { FORK_PALETTE } from "@/theme/tokens";

interface TraceCard extends CardRef {
  architecture_state: string;
  hops: number;
  role: "dependency" | "ownership" | "change" | "context";
}

interface TraceData {
  root: CardRef;
  layers: { category: string; cards: TraceCard[] }[];
  other: TraceCard[];
  scope: { cancelled_projects: number };
}

export default function ServiceTraceabilityReport() {
  const { t } = useTranslation(["reports", "common"]);
  const [searchParams, setSearchParams] = useSearchParams();
  // Deep-link: ?card_id=… (e.g. from a GovService card).
  const cardId = searchParams.get("card_id");
  const [service, setService] = useState<CardOption | null>(null);
  const { data, loading, error } = useApiQuery<TraceData>(
    cardId ? `/reports/service-traceability?card_id=${encodeURIComponent(cardId)}` : null,
    { keepPreviousData: false },
  );
  const { types } = useMetamodel();
  const typeLabel = useTypeLabel();
  const { categories } = useCardTypeCategories();
  const layerLabel = useCategoryLabel();
  const layerName = (key: string) => layerLabel(categories.find((c) => c.key === key)) || key;
  const pathText = usePathText();

  const onPick = (option: CardOption | null) => {
    setService(option);
    setSearchParams(option ? { card_id: option.id } : {}, { replace: true });
  };

  const chip = (c: TraceCard) => {
    const typeDef = types.find((ty) => ty.key === c.type);
    return (
      <Tooltip key={c.id} title={pathText(c)} describeChild>
        <Chip
          size="small"
          variant="outlined"
          component={RouterLink}
          to={`/cards/${c.id}`}
          clickable
          sx={{
            justifyContent: "flex-start",
            // The type and the role stand at the end: they must not be cut off.
            height: "auto",
            py: 0.25,
            "& .MuiChip-label": { whiteSpace: "normal" },
            ...(c.architecture_state === "target" && {
              borderStyle: "dashed",
              borderColor: FORK_PALETTE.green800,
            }),
          }}
          label={`${c.name} · ${typeDef ? typeLabel(typeDef) : c.type}${
            c.hops > 1 ? ` (${t("serviceTraceability.indirect")})` : ""
          }${c.role === "dependency" ? "" : ` (${t(`serviceTraceability.role.${c.role}`)})`}`}
        />
      </Tooltip>
    );
  };

  const section = (category: string, title: string, cards: TraceCard[]) => {
    const needed = cards.filter((c) => c.role === "dependency");
    const linked = cards.filter((c) => c.role !== "dependency");
    return (
      <Paper key={category} variant="outlined" sx={{ overflow: "hidden" }}>
        <Box
          sx={{
            px: 1.5,
            py: 1,
            bgcolor: (LAYER_COLORS as Record<string, string>)[category] ?? FORK_PALETTE.blueGrey500,
            color: FORK_PALETTE.white,
          }}
        >
          <Typography variant="subtitle2">{title}</Typography>
        </Box>
        <Box sx={{ p: 1.5, display: "flex", flexDirection: "column", gap: 1 }}>
          {cards.length === 0 && (
            <Typography variant="caption" color="text.disabled">
              —
            </Typography>
          )}
          {needed.map(chip)}
          {linked.length > 0 && (
            <>
              <Typography variant="caption" color="text.secondary">
                {t("serviceTraceability.linkedOnly")}
              </Typography>
              {linked.map(chip)}
            </>
          )}
        </Box>
      </Paper>
    );
  };

  return (
    <Box sx={{ p: 3 }}>
      <Typography variant="h5" fontWeight={700} sx={{ mb: 0.5 }}>
        {t("serviceTraceability.title")}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2, maxWidth: 900 }}>
        {t("serviceTraceability.subtitle")}
      </Typography>

      <Box sx={{ maxWidth: 480, mb: 3 }}>
        <CardPicker
          types="GovService"
          value={service?.id === cardId ? service : (data?.root ?? null)}
          onChange={onPick}
          label={t("serviceTraceability.pickService")}
        />
      </Box>

      {!cardId && <Alert severity="info">{t("serviceTraceability.choose")}</Alert>}
      {error && <Alert severity="error">{error.message}</Alert>}
      {loading && (
        <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
          <CircularProgress />
        </Box>
      )}

      {data && !loading && (
        <>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 2 }}>
            <MaterialSymbol icon="assured_workload" size={22} color={FORK_PALETTE.cyan800} />
            <Typography variant="h6">
              <Link component={RouterLink} to={`/cards/${data.root.id}`} underline="hover">
                {data.root.name}
              </Link>
            </Typography>
          </Box>
          {data.scope.cancelled_projects > 0 && (
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              {t("serviceTraceability.cancelled", { n: data.scope.cancelled_projects })}
            </Typography>
          )}

          {data.layers.every((l) => l.cards.length === 0) && data.other.length === 0 ? (
            <Alert severity="info">{t("serviceTraceability.empty")}</Alert>
          ) : (
            <Box
              sx={{
                display: "grid",
                gap: 2,
                gridTemplateColumns: { xs: "1fr", md: "repeat(4, minmax(0, 1fr))" },
              }}
            >
              {data.layers.map((layer) => section(layer.category, layerName(layer.category), layer.cards))}
              {data.other.length > 0 && section("other", t("serviceTraceability.other"), data.other)}
            </Box>
          )}
        </>
      )}
    </Box>
  );
}
