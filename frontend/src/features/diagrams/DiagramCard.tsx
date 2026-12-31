/** One diagram in the gallery: its picture, its name, whose it is and what it holds. */
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import CardActionArea from "@mui/material/CardActionArea";
import IconButton from "@mui/material/IconButton";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { alpha } from "@mui/material/styles";
import MaterialSymbol from "@/components/MaterialSymbol";
import OriginChip from "@/components/OriginChip";
import { useDateFormat } from "@/hooks/useDateFormat";
import { FAVORITE_COLOR, STATUS_COLORS } from "@/theme/tokens";
import type { DiagramSummary } from "@/types";
import DiagramThumbnail from "./DiagramThumbnail";

interface Props {
  diagram: DiagramSummary;
  onOpen: () => void;
  onMenu: (anchor: HTMLElement) => void;
  onToggleFavorite: () => void;
}

function Fact({ icon, children }: { icon: string; children: React.ReactNode }) {
  return (
    <Stack direction="row" spacing={0.75} alignItems="center" sx={{ minWidth: 0, color: "text.secondary" }}>
      <Box component="span" aria-hidden sx={{ display: "flex", flexShrink: 0 }}>
        <MaterialSymbol icon={icon} size={16} />
      </Box>
      <Typography variant="caption" noWrap>
        {children}
      </Typography>
    </Stack>
  );
}

export default function DiagramCard({ diagram: d, onOpen, onMenu, onToggleFavorite }: Props) {
  const { t } = useTranslation("diagrams");
  const { formatDate } = useDateFormat();
  const linked = d.card_ids?.length ?? 0;
  const favoriteLabel = t(d.is_favorite ? "gallery.favorite.remove" : "gallery.favorite.add");
  const overlayButton = {
    position: "absolute",
    top: 6,
    bgcolor: (th: { palette: { background: { paper: string } } }) => alpha(th.palette.background.paper, 0.85),
    "&:hover": {
      bgcolor: (th: { palette: { background: { paper: string } } }) => alpha(th.palette.background.paper, 0.95),
    },
  } as const;
  return (
    <Card
      variant="outlined"
      sx={{ display: "flex", flexDirection: "column", position: "relative", "&:hover": { borderColor: "primary.main" } }}
    >
      <CardActionArea
        onClick={onOpen}
        sx={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "stretch", justifyContent: "flex-start" }}
      >
        <DiagramThumbnail diagram={d} />
        <Box sx={{ p: 1.5, flex: 1, display: "flex", flexDirection: "column" }}>
          {/* Two lines, so diagrams that differ at the end of the name can be told apart. */}
          <Typography
            variant="subtitle2"
            component="h3"
            dir="auto"
            title={d.name}
            sx={{
              textAlign: "left",
              fontWeight: 600,
              lineHeight: 1.35,
              overflowWrap: "anywhere",
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
            }}
          >
            {d.name}
          </Typography>
          {d.updated_at && (
            <Typography variant="caption" color="text.secondary" component="div" noWrap>
              {t("gallery.updated", { date: formatDate(d.updated_at) })}
            </Typography>
          )}
          <Stack spacing={0.25} sx={{ mt: 1, flex: 1 }}>
            {d.created_by_name && (
              <Fact icon="person">
                <bdi>{d.created_by_name}</bdi>
              </Fact>
            )}
            <Fact icon="widgets">
              {d.card_count ? t("gallery.cardsOnCanvas", { count: d.card_count }) : t("gallery.noCardsOnCanvas")}
            </Fact>
            {linked > 0 && <Fact icon="link">{t("gallery.linkedCardCount", { count: linked })}</Fact>}
          </Stack>
          <Box sx={{ mt: 0.5 }}>
            <OriginChip origin={d.created_via} name={d.created_by_name} at={d.created_at} />
          </Box>
        </Box>
      </CardActionArea>

      <Tooltip title={favoriteLabel}>
        <IconButton
          size="small"
          aria-label={favoriteLabel}
          aria-pressed={!!d.is_favorite}
          onClick={onToggleFavorite}
          sx={{ ...overlayButton, insetInlineStart: 6 }}
        >
          <MaterialSymbol
            icon="star"
            size={18}
            color={d.is_favorite ? FAVORITE_COLOR : STATUS_COLORS.neutral}
            style={d.is_favorite ? { fontVariationSettings: "'FILL' 1" } : undefined}
          />
        </IconButton>
      </Tooltip>
      <Tooltip title={t("gallery.menu.options", { name: d.name })}>
        <IconButton
          size="small"
          aria-label={t("gallery.menu.options", { name: d.name })}
          aria-haspopup="menu"
          onClick={(e) => onMenu(e.currentTarget)}
          sx={{ ...overlayButton, insetInlineEnd: 6 }}
        >
          <MaterialSymbol icon="more_vert" size={18} />
        </IconButton>
      </Tooltip>
    </Card>
  );
}
