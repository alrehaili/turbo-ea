/**
 * AppModulesReport — the NEA "Landscape of Application Modules" viewpoint:
 * the Application hierarchy (application ⊃ modules) as an indented tree,
 * mirroring the Org Chart renderer. [FORK FEATURE] — noraPlan.md WP6.7.
 */
import { useTranslation } from "react-i18next";
import { useApiQuery } from "@/hooks/useApiQuery";
import ReportShell from "./ReportShell";
import { Link as RouterLink } from "react-router";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import Link from "@mui/material/Link";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useSubtypeLabel } from "@/hooks/useResolveLabel";
import type { Card } from "@/types";
import { FORK_PALETTE } from "@/theme/tokens";

interface TreeNode {
  card: Card;
  children: TreeNode[];
}

function buildTree(cards: Card[]): TreeNode[] {
  const nodes = new Map<string, TreeNode>(cards.map((c) => [c.id, { card: c, children: [] }]));
  const roots: TreeNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.card.parent_id ? nodes.get(node.card.parent_id) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  const sortRec = (list: TreeNode[]) => {
    list.sort((a, b) => a.card.name.localeCompare(b.card.name));
    list.forEach((n) => sortRec(n.children));
  };
  sortRec(roots);
  return roots;
}

export default function AppModulesReport() {
  const { t } = useTranslation(["reports"]);
  const { data, error, refetch } = useApiQuery<{ items: Card[] }>(
    "/cards?type=Application&page_size=10000",
  );
  const cards = data?.items;
  const { types } = useMetamodel();
  const subtypeLabel = useSubtypeLabel();
  const appType = types.find((ty) => ty.key === "Application");

  if (!cards) {
    return (
      <ReportShell title={t("appModules.title")} icon="widgets" description={t("appModules.subtitle")} loading error={error} onRetry={refetch} />
    );
  }

  const renderNode = (node: TreeNode, level: number) => {
    const subtypeDef = appType?.subtypes?.find((s) => s.key === node.card.subtype);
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
          <MaterialSymbol
            icon={level === 0 ? "apps" : "widgets"}
            size={18}
            color={level === 0 ? FORK_PALETTE.oceanBlue : FORK_PALETTE.blueGrey400}
          />
          <Link
            component={RouterLink}
            to={`/cards/${node.card.id}`}
            underline="hover"
            sx={{ fontWeight: level === 0 ? 600 : 400 }}
          >
            {node.card.name}
          </Link>
          {subtypeDef && (
            <Typography variant="caption" color="text.secondary">
              {subtypeLabel(subtypeDef)}
            </Typography>
          )}
          {node.children.length > 0 && (
            <Chip size="small" variant="outlined" label={node.children.length} sx={{ height: 18 }} />
          )}
        </Box>
        {node.children.map((child) => renderNode(child, level + 1))}
      </Box>
    );
  };

  const roots = buildTree(cards);

  return (
    <ReportShell title={t("appModules.title")} icon="widgets" description={t("appModules.subtitle")}>
      {roots.length === 0 ? (
        <Alert severity="info">{t("appModules.empty")}</Alert>
      ) : (
        <Paper variant="outlined">{roots.map((r) => renderNode(r, 0))}</Paper>
      )}
    </ReportShell>
  );
}
