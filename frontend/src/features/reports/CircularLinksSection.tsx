import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import Link from "@mui/material/Link";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useRelationLabel } from "@/hooks/useResolveLabel";

interface Circle {
  /** `warn`: may exist. `prevent`: not allowed, so older than its rule. */
  policy: "warn" | "prevent";
  /** All the cards that lead to each other; `cards` is one way round. */
  size: number;
  cards: { id: string; name: string; type: string }[];
  /** What leads from each card to the next: a relation type key or a column. */
  links: string[];
}

/**
 * Cards that lead back to themselves, such as applications that depend on each
 * other (`GET /reports/circular-relations`). Renders nothing when there are none.
 */
export default function CircularLinksSection({ onOpenCard }: { onOpenCard: (id: string) => void }) {
  const { t } = useTranslation("reports");
  const { relationTypes } = useMetamodel();
  const relationLabel = useRelationLabel();
  const { data } = useApiQuery<{ total: number; circles?: Circle[] }>("/reports/circular-relations");
  const circles = data?.circles ?? [];
  if (!data || circles.length === 0) return null;

  const linkLabel = (key: string) => {
    if (key === "parent_id") return t("dataQuality.circles.parent");
    if (key === "successor_id") return t("dataQuality.circles.successor");
    return relationLabel(relationTypes.find((rt) => rt.key === key));
  };

  return (
    <Paper variant="outlined" sx={{ p: 2 }}>
      <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
        {t("dataQuality.circles.title", { total: data.total })}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        {t("dataQuality.circles.hint")}
      </Typography>
      {circles.map((circle) => (
        <Box
          key={`${circle.links[0]}:${circle.cards[0].id}`}
          sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 1, py: 0.75 }}
        >
          <Chip
            size="small"
            color={circle.policy === "prevent" ? "error" : "warning"}
            variant="outlined"
            label={t(`dataQuality.circles.${circle.policy}`)}
          />
          {circle.cards.map((card, i) => (
            <Fragment key={card.id}>
              <Link component="button" variant="body2" onClick={() => onOpenCard(card.id)}>
                {card.name}
              </Link>
              <Typography variant="caption" color="text.secondary">
                {linkLabel(circle.links[i])}
              </Typography>
            </Fragment>
          ))}
          <Typography variant="body2">{circle.cards[0].name}</Typography>
          {circle.size > circle.cards.length && (
            <Typography variant="caption" color="text.secondary">
              {t("dataQuality.circles.more", { total: circle.size })}
            </Typography>
          )}
        </Box>
      ))}
      {data.total > circles.length && (
        <Typography variant="caption" color="text.secondary">
          {t("dataQuality.showingOf", { shown: circles.length, total: data.total })}
        </Typography>
      )}
    </Paper>
  );
}
