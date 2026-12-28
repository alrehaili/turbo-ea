/**
 * A card at a glance beside the Inventory: who it is, a few of its fields, what
 * it is connected to, and the way to the full card. Nothing here is edited; a
 * caller that opens a card on a section or a field to edit uses
 * `CardDetailSidePanel`.
 *
 * Non-modal on purpose (#1289): the grid beside it keeps scrolling, filtering
 * and opening other cards.
 */
import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { Link as RouterLink } from "react-router";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Drawer from "@mui/material/Drawer";
import IconButton from "@mui/material/IconButton";
import LinearProgress from "@mui/material/LinearProgress";
import Link from "@mui/material/Link";
import Portal from "@mui/material/Portal";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";
import { api, isAbortError } from "@/api/client";
import ApprovalStatusBadge from "@/components/ApprovalStatusBadge";
import CardLogoAvatar from "@/components/CardLogoAvatar";
import LifecycleBadge from "@/components/LifecycleBadge";
import MaterialSymbol from "@/components/MaterialSymbol";
import { pickKeyFields } from "@/features/cards/keyFields";
import { hiddenFieldKeys, makeSectionConfigReader } from "@/features/cards/sectionConfig";
import { DataQualityPill } from "@/features/cards/sections";
import KeyFacts from "@/features/cards/sections/KeyFacts";
import { useCardSubtypeLabel } from "@/hooks/useCardSubtypeLabel";
import { useCurrency } from "@/hooks/useCurrency";
import { useAbortableEffect } from "@/hooks/useLatestRequest";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useReadableCardTypes } from "@/hooks/useReadableCardTypes";
import { useRelationLabel, useTypeLabel } from "@/hooks/useResolveLabel";
import { isRelationInEffect } from "@/lib/relationLifecycle";
import { otherEnd } from "@/lib/relationSort";
import { looksLikeHtml, richHtmlToText } from "@/lib/richHtml";
import type { Card, Relation } from "@/types";

/** Groups listed, and cards named in each, before the rest becomes a count. */
export const PREVIEW_GROUPS = 5;
export const PREVIEW_CARDS_PER_GROUP = 3;

interface Props {
  /** The card shown; `null` closes the panel. */
  cardId: string | null;
  onClose: () => void;
  /** Show a connected card in place of this one. */
  onShowCard: (cardId: string) => void;
  /** The full card is about to open in this tab. */
  onOpenFullCard?: (cardId: string) => void;
}

function plainText(value: string): string {
  return looksLikeHtml(value) ? richHtmlToText(value) : value;
}

export default function CardPreviewPanel({ cardId, onClose, onShowCard, onOpenFullCard }: Props) {
  const { t } = useTranslation(["cards", "common"]);
  const { getType, relationTypes } = useMetamodel();
  const readable = useReadableCardTypes("module");
  const typeLabel = useTypeLabel();
  const subtypeLabel = useCardSubtypeLabel();
  const relationLabel = useRelationLabel();
  const { fmt } = useCurrency();
  const [card, setCard] = useState<Card | null>(null);
  const [relations, setRelations] = useState<Relation[] | null>(null);
  const [error, setError] = useState("");
  const [relationsError, setRelationsError] = useState("");
  // State, not a ref: the portal and the drawer mount it after this renders.
  const [heading, setHeading] = useState<HTMLHeadingElement | null>(null);

  useAbortableEffect(
    async ({ signal, isCurrent }) => {
      setCard(null);
      setRelations(null);
      setError("");
      setRelationsError("");
      if (!cardId) return;
      const failure = (e: unknown) =>
        e instanceof Error ? e.message : t("common:errors.generic");
      await Promise.all([
        api
          .get<Card>(`/cards/${cardId}`, { signal })
          .then((c) => {
            if (isCurrent()) setCard(c);
          })
          .catch((e) => {
            if (isCurrent() && !isAbortError(e)) setError(failure(e));
          }),
        api
          .get<Relation[]>(`/relations?card_id=${cardId}`, { signal })
          .then((rows) => {
            if (isCurrent()) setRelations(rows);
          })
          .catch((e) => {
            if (isCurrent() && !isAbortError(e)) setRelationsError(failure(e));
          }),
      ]);
    },
    [cardId],
  );

  // The panel follows the page in the document, so a keyboard user would have
  // to tab through the whole grid to reach it. Its heading takes the focus
  // whenever it shows a card; the caller puts it back on close.
  useEffect(() => {
    if (cardId) heading?.focus({ preventScroll: true });
  }, [cardId, heading]);

  const type = card ? getType(card.type) : undefined;
  const fields = card
    ? pickKeyFields(type, card.attributes, {
        hiddenFieldKeys: hiddenFieldKeys(type?.subtypes, card.subtype, {}, []),
        includeDescriptionFields: true,
      })
    : [];
  const descriptionHidden = makeSectionConfigReader(type?.section_config, []).hidden("description");
  const description =
    card?.description && !descriptionHidden ? plainText(card.description).trim() : "";

  const groups = useMemo(() => {
    if (!relations || !cardId) return [];
    const readableKeys = new Set(readable.map((x) => x.key));
    const byKey = new Map(relationTypes.map((rt) => [rt.key, rt]));
    const out = new Map<
      string,
      { key: string; label: string; cards: { id: string; name: string }[] }
    >();
    for (const r of relations) {
      const other = otherEnd(r, cardId);
      const rt = byKey.get(r.type);
      if (!other || !rt || rt.is_hidden || !readableKeys.has(other.type)) continue;
      if (!isRelationInEffect(r.lifecycle)) continue;
      const incoming = r.source_id !== cardId;
      const key = `${r.type}:${incoming}`;
      let group = out.get(key);
      if (!group) {
        const verb = relationLabel(rt, incoming);
        group = {
          key,
          label: `${verb} ${typeLabel(getType(other.type)) || other.type}`,
          cards: [],
        };
        out.set(key, group);
      }
      group.cards.push({ id: other.id, name: other.name });
    }
    return [...out.values()].sort((a, b) => b.cards.length - a.cards.length);
  }, [relations, cardId, readable, relationTypes, relationLabel, typeLabel, getType]);

  return (
    <Portal>
      <Drawer
        anchor="right"
        variant="persistent"
        open={cardId !== null}
        slotProps={{ transition: { unmountOnExit: true } }}
        PaperProps={{
          role: "complementary",
          "aria-label": t("preview.title"),
          onKeyDown: (e: KeyboardEvent) => {
            if (e.key === "Escape" && !e.defaultPrevented) onClose();
          },
          sx: {
            width: { xs: "100%", sm: 420 },
            boxShadow: 16,
            display: "flex",
            flexDirection: "column",
          },
        }}
      >
        <Box
          sx={{ p: 2, pb: 1.5, borderBottom: 1, borderColor: "divider", flexShrink: 0 }}
        >
          <Box sx={{ display: "flex", alignItems: "flex-start", gap: 1.5 }}>
            {card && type && (
              <CardLogoAvatar
                cardId={card.id}
                logoUpdatedAt={card.logo_updated_at}
                typeIcon={type.icon}
                typeColor={type.color}
                size={36}
                radius={1.5}
              />
            )}
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography
                ref={setHeading}
                tabIndex={-1}
                component="h2"
                variant="h6"
                dir="auto"
                sx={{ lineHeight: 1.3, overflowWrap: "anywhere", outline: "none" }}
              >
                {card?.name ?? (error ? t("preview.title") : t("common:labels.loading"))}
              </Typography>
              {card && (
                <Typography variant="body2" color="text.secondary">
                  {[
                    typeLabel(type) || card.type,
                    subtypeLabel(card.type, card.subtype),
                    card.reference,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Typography>
              )}
            </Box>
            <IconButton size="small" onClick={onClose} aria-label={t("preview.close")}>
              <MaterialSymbol icon="close" size={20} />
            </IconButton>
          </Box>
          {card && (
            <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 0.75, mt: 1 }}>
              {card.status === "ARCHIVED" && (
                <Chip size="small" color="warning" label={t("common:status.archived")} />
              )}
              <DataQualityPill value={card.data_quality} cardId={card.id} cardType={card.type} />
              <LifecycleBadge lifecycle={card.lifecycle} />
              <ApprovalStatusBadge status={card.approval_status} />
            </Box>
          )}
        </Box>

        <Box sx={{ flex: 1, minHeight: 0, overflowY: "auto", p: 2 }}>
          {error && <Alert severity="error">{error}</Alert>}
          {!card && !error && <LinearProgress />}
          {card && (
            <Box sx={{ display: "flex", flexDirection: "column", gap: 2.5 }}>
              {description && (
                <Typography
                  variant="body2"
                  dir="auto"
                  sx={{
                    display: "-webkit-box",
                    WebkitBoxOrient: "vertical",
                    WebkitLineClamp: 5,
                    overflow: "hidden",
                    overflowWrap: "anywhere",
                  }}
                >
                  {description}
                </Typography>
              )}
              {fields.length > 0 && (
                <Box component="section">
                  <Typography component="h3" variant="subtitle2" sx={{ mb: 1 }}>
                    {t("overview.keyFacts")}
                  </Typography>
                  <KeyFacts
                    fields={fields}
                    attributes={card.attributes}
                    currencyFmt={fmt}
                    minColumnWidth={160}
                  />
                </Box>
              )}
              <Box component="section">
                <Typography component="h3" variant="subtitle2" sx={{ mb: 1 }}>
                  {t("preview.connections")}
                </Typography>
                {relationsError ? (
                  <Alert severity="error">{relationsError}</Alert>
                ) : relations === null ? (
                  <LinearProgress />
                ) : groups.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    {t("preview.noConnections")}
                  </Typography>
                ) : (
                  <Box sx={{ display: "flex", flexDirection: "column", gap: 1.25 }}>
                    {groups.slice(0, PREVIEW_GROUPS).map((g) => (
                      <Box key={g.key} data-testid="preview-connection-group">
                        <Typography variant="caption" color="text.secondary" display="block">
                          {`${g.label} (${g.cards.length})`}
                        </Typography>
                        {g.cards.slice(0, PREVIEW_CARDS_PER_GROUP).map((c) => (
                          <Link
                            key={c.id}
                            component="button"
                            type="button"
                            variant="body2"
                            underline="hover"
                            onClick={() => onShowCard(c.id)}
                            sx={{ display: "block", textAlign: "start", overflowWrap: "anywhere" }}
                          >
                            <bdi>{c.name}</bdi>
                          </Link>
                        ))}
                        {g.cards.length > PREVIEW_CARDS_PER_GROUP && (
                          <Typography variant="caption" color="text.secondary">
                            {t("preview.moreCards", {
                              count: g.cards.length - PREVIEW_CARDS_PER_GROUP,
                            })}
                          </Typography>
                        )}
                      </Box>
                    ))}
                    {groups.length > PREVIEW_GROUPS && (
                      <Typography variant="caption" color="text.secondary">
                        {t("preview.moreGroups", { count: groups.length - PREVIEW_GROUPS })}
                      </Typography>
                    )}
                  </Box>
                )}
              </Box>
            </Box>
          )}
        </Box>

        {cardId && !error && (
          <Box sx={{ p: 2, borderTop: 1, borderColor: "divider", flexShrink: 0 }}>
            <Button
              fullWidth
              variant="contained"
              component={RouterLink}
              to={`/cards/${cardId}`}
              onClick={(e: React.MouseEvent) => {
                if (e.ctrlKey || e.metaKey || e.shiftKey) return;
                onOpenFullCard?.(cardId);
              }}
              endIcon={<MaterialSymbol icon="arrow_forward" size={18} />}
              sx={{ "[dir=rtl] & .MuiButton-endIcon": { transform: "scaleX(-1)" } }}
            >
              {t("preview.openFullCard")}
            </Button>
          </Box>
        )}
      </Drawer>
    </Portal>
  );
}
