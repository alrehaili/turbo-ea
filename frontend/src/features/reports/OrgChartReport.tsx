/**
 * OrgChartReport — the NORA BA "Organization Chart" artifact: the organization
 * hierarchy as a chart to explore (`OrgChartGraph`) or as an indented list. [FORK FEATURE] — noraPlan.md WP3.4.
 * Draws Organizational Units under NORA, Organization cards otherwise
 * (`pickOrgChartType`).
 */
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router";
import Box from "@mui/material/Box";
import CircularProgress from "@mui/material/CircularProgress";
import Alert from "@mui/material/Alert";
import Link from "@mui/material/Link";
import Paper from "@mui/material/Paper";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useOptionLabel, useSubtypeLabel } from "@/hooks/useResolveLabel";
import { useMetamodel } from "@/hooks/useMetamodel";
import type { Card } from "@/types";
import OrgChartGraph from "./OrgChartGraph";
import { buildTree, orgNodeIcon, orgNodeKind, pickOrgChartType, type TreeNode } from "./orgChart";
import { FORK_PALETTE } from "@/theme/tokens";

// Color mapping for org hierarchy levels (business layer colors)
const ORG_LEVEL_COLORS: Record<number, string> = {
  0: FORK_PALETTE.azure, // Root (Sector) — primary blue
  1: FORK_PALETTE.blue800, // Level 1 — darker blue
  2: FORK_PALETTE.blue900, // Level 2 — even darker
  3: FORK_PALETTE.indigo900, // Level 3+ — navy
};

export default function OrgChartReport() {
  const { t } = useTranslation(["reports", "common"]);
  const { types, loading: typesLoading } = useMetamodel();
  const subtypeLabel = useSubtypeLabel();
  const optionLabel = useOptionLabel();
  const orgType = pickOrgChartType(types);
  const { data, loading, error } = useApiQuery<{ items: Card[] }>(
    orgType ? `/cards?type=${encodeURIComponent(orgType.key)}&page_size=10000` : null,
  );
  const items = data?.items;
  const cards = useMemo(() => (error ? [] : items), [error, items]);
  const unitTypeOptions = useMemo(
    () =>
      orgType?.fields_schema
        ?.flatMap((section) => section.fields)
        .find((field) => field.key === "unitType")?.options ?? [],
    [orgType],
  );

  const [view, setView] = useState<"chart" | "list">("chart");
  const roots = useMemo(() => buildTree(cards ?? []), [cards]);
  /** What kind of unit a card is, in the metamodel's words; "" when it says none. */
  const kindOf = useCallback(
    (card: Card): string => {
      const subtype = orgType?.subtypes?.find((s) => s.key === card.subtype);
      if (subtype) return subtypeLabel(subtype);
      return optionLabel(unitTypeOptions.find((o) => o.key === card.attributes?.unitType));
    },
    [orgType, unitTypeOptions, subtypeLabel, optionLabel],
  );

  if (typesLoading || loading || (orgType && !cards)) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  const renderNode = (node: TreeNode, level: number) => {
    const kind = kindOf(node.card);
    const icon = orgNodeIcon(orgNodeKind(node.card));
    // Use hierarchical color or fallback to grey for deep levels
    const color = ORG_LEVEL_COLORS[level] || FORK_PALETTE.blueGrey600;

    return (
      <Box key={node.card.id}>
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1,
            py: 0.75,
            pl: 2 + level * 3,
            borderBottom: "1px solid",
            borderColor: "divider",
          }}
        >
          <MaterialSymbol icon={icon} size={18} color={color} />
          <Link
            component={RouterLink}
            to={`/cards/${node.card.id}`}
            underline="hover"
            sx={{ fontWeight: level === 0 ? 600 : 400 }}
          >
            {node.card.name}
          </Link>
          {kind && (
            <Typography variant="caption" color="text.secondary">
              {kind}
            </Typography>
          )}
        </Box>
        {node.children.map((child) => renderNode(child, level + 1))}
      </Box>
    );
  };

  return (
    <Box sx={{ p: 3 }}>
      <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 1, mb: 0.5 }}>
        <Typography variant="h5" fontWeight={700} sx={{ flex: 1 }}>
          {t("orgChart.title")}
        </Typography>
        {roots.length > 0 && (
          <ToggleButtonGroup
            exclusive
            size="small"
            value={view}
            aria-label={t("orgChart.view")}
            onChange={(_, next: "chart" | "list" | null) => next && setView(next)}
          >
            <ToggleButton value="chart" sx={{ gap: 0.5 }}>
              <MaterialSymbol icon="account_tree" size={18} />
              {t("orgChart.viewChart")}
            </ToggleButton>
            <ToggleButton value="list" sx={{ gap: 0.5 }}>
              <MaterialSymbol icon="format_list_bulleted" size={18} />
              {t("orgChart.viewList")}
            </ToggleButton>
          </ToggleButtonGroup>
        )}
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {t("orgChart.subtitle")}
      </Typography>
      {roots.length === 0 ? (
        <Alert severity="info">{t("orgChart.empty")}</Alert>
      ) : view === "chart" ? (
        <OrgChartGraph roots={roots} units={cards?.length ?? 0} kindOf={kindOf} />
      ) : (
        <Paper variant="outlined">{roots.map((r) => renderNode(r, 0))}</Paper>
      )}
    </Box>
  );
}
