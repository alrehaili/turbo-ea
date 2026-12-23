/** Card links that tell a direct relationship from a worked-out path (GD-36). */
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Tooltip from "@mui/material/Tooltip";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useRelationLabel } from "@/hooks/useResolveLabel";
import type { CardRef } from "./types";

/** Every recorded relationship between the row's first card and this one. */
export function usePathText() {
  const { relationTypes } = useMetamodel();
  const relationLabel = useRelationLabel();
  return useCallback((card: CardRef): string => {
    if (!card.path) return "";
    const steps = card.path.steps.map((s) => {
      const type = relationTypes.find((r) => r.key === s.relation);
      return `[${type ? relationLabel(type, s.reverse) : s.relation}] ${s.card.name}`;
    });
    return [card.path.start.name, ...steps].join(" → ");
  }, [relationTypes, relationLabel]);
}

/** Cards of a cell; one that is not linked directly is dashed and says its path. */
export function PathLinks({ cards, pathText }: { cards: CardRef[]; pathText: (card: CardRef) => string }) {
  return (
    <>
      {cards.map((card, index) => (
        <Box component="span" key={card.id}>
          {index > 0 && ", "}
          {card.path ? (
            <Tooltip title={pathText(card)} describeChild>
              <Link
                component={RouterLink}
                to={`/cards/${card.id}`}
                dir="auto"
                underline="none"
                sx={{ borderBottom: "1px dashed", fontStyle: "italic" }}
              >
                {card.name}
                <MaterialSymbol icon="conversion_path" size={14} style={{ marginInlineStart: 2 }} />
              </Link>
            </Tooltip>
          ) : (
            <Link component={RouterLink} to={`/cards/${card.id}`} dir="auto">
              {card.name}
            </Link>
          )}
        </Box>
      ))}
    </>
  );
}

/** The same cards as text, each indirect one with its path: for search and export. */
export function usePathNames() {
  const { t } = useTranslation("reports");
  const pathText = usePathText();
  return useCallback(
    (cards: CardRef[]): string =>
      cards
        .map((c) => (c.path ? t("govorg.view.exportPath", { name: c.name, path: pathText(c) }) : c.name))
        .join(", "),
    [t, pathText],
  );
}
