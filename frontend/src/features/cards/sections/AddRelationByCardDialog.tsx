import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";
import Typography from "@mui/material/Typography";
import useMediaQuery from "@mui/material/useMediaQuery";
import { useTheme } from "@mui/material/styles";
import { api } from "@/api/client";
import CardPicker, { type CardOption } from "@/components/CardPicker";
import { useTrackOwnCardWrite } from "@/features/cards/ownCardWrite";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useRelationLabel, useResolveLabel, useTypeLabel } from "@/hooks/useResolveLabel";
import { groupByPurpose } from "@/lib/relationPurpose";
import { relationLifecycleState, todayLifecycleMs } from "@/lib/relationLifecycle";
import { onSide, sideKey, type RelationSide } from "@/lib/relationSort";
import type { Relation, RelationType } from "@/types";
import RelationAttributesEditor, {
  hasEditableRelationAttributes,
  type RelationAttributes,
} from "./RelationAttributesEditor";

type Side = RelationSide<RelationType>;

/**
 * Link a card by naming the card first: only the relationships that can join
 * the two are offered, each with its meaning. The server has the last word
 * (`relation_rules.py`); a full or already linked side is only shown as such.
 */
export default function AddRelationByCardDialog({
  open,
  onClose,
  fsId,
  cardTypeKey,
  sides,
  relations,
  onAdded,
}: {
  open: boolean;
  /** `addedCount` lets the caller reconcile once per batch. */
  onClose: (addedCount: number) => void;
  fsId: string;
  cardTypeKey: string;
  /** What this card may be linked by, seen from its end. */
  sides: Side[];
  relations: Relation[];
  onAdded: (rel: Relation) => void;
}) {
  const { t } = useTranslation(["cards", "common"]);
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down("sm"));
  const { getType } = useMetamodel();
  const typeLabel = useTypeLabel();
  const relLabel = useRelationLabel();
  const resolve = useResolveLabel();
  const trackOwnWrite = useTrackOwnCardWrite();
  const [card, setCard] = useState<CardOption | null>(null);
  const [picked, setPicked] = useState("");
  const [attributes, setAttributes] = useState<RelationAttributes>({});
  const [added, setAdded] = useState<{ id: string; text: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setCard(null);
    setPicked("");
    setAttributes({});
    setAdded([]);
    setError("");
  }, [open]);

  const otherKey = (s: Side) => (s.isSource ? s.rt.target_type_key : s.rt.source_type_key);
  const types = useMemo(() => [...new Set(sides.map(otherKey))], [sides]);
  const self = useMemo(() => [fsId], [fsId]);

  const choices = useMemo(() => {
    if (!card) return [];
    const today = todayLifecycleMs();
    return sides
      .filter((s) => otherKey(s) === card.type)
      .map((s) => {
        const held = relations.filter((r) => onSide(r, s.rt.key, fsId, s.isSource));
        const limit = s.isSource ? s.rt.max_targets_per_source : s.rt.max_sources_per_target;
        const inUse = held.filter((r) => relationLifecycleState(r.lifecycle, today) !== "ended");
        const blocked = held.some((r) => (s.isSource ? r.target_id : r.source_id) === card.id)
          ? t("relations.rowLinked")
          : limit && inUse.length >= limit
            ? t("relations.byCard.full", { limit })
            : "";
        return { ...s, id: sideKey(s.rt, s.isSource), blocked };
      });
  }, [card, sides, relations, fsId, t]);

  const free = choices.filter((c) => !c.blocked);
  // The only possible answer needs no question.
  const choice = free.find((c) => c.id === picked) ?? (free.length === 1 ? free[0] : undefined);
  const missing = (choice?.rt.attributes_schema ?? []).some(
    (f) => f.required && attributes[f.key] === undefined,
  );

  const pickCard = (next: CardOption | null) => {
    setCard(next);
    setPicked("");
    setAttributes({});
    setError("");
  };

  const add = async () => {
    if (!choice || !card) return;
    const { rt, isSource } = choice;
    setBusy(true);
    setError("");
    try {
      const created = await trackOwnWrite(() =>
        api.post<Relation>("/relations", {
          type: rt.key,
          source_id: isSource ? fsId : card.id,
          target_id: isSource ? card.id : fsId,
          ...(Object.keys(attributes).length > 0 ? { attributes } : {}),
        }),
      );
      const ref = { id: card.id, type: card.type, name: card.name };
      onAdded({ ...created, ...(isSource ? { target: ref } : { source: ref }) });
      setAdded((prev) => [
        ...prev,
        { id: created.id, text: `${relLabel(rt, !isSource)} ${card.name}` },
      ]);
      pickCard(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("relations.errors.create"));
    } finally {
      setBusy(false);
    }
  };

  const ownType = getType(cardTypeKey);
  const close = () => onClose(added.length);

  return (
    <Dialog open={open} onClose={close} maxWidth="sm" fullWidth fullScreen={fullScreen}>
      <DialogTitle>{t("relations.add")}</DialogTitle>
      <DialogContent dividers sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
        {error && (
          <Alert severity="error" onClose={() => setError("")}>
            {error}
          </Alert>
        )}
        {added.length > 0 && (
          <Box aria-live="polite">
            <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 0.5 }}>
              {t("relations.addedCount", { count: added.length })}
            </Typography>
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>
              {added.map((a) => (
                <Chip key={a.id} size="small" label={a.text} />
              ))}
            </Box>
          </Box>
        )}
        <CardPicker
          types={types}
          excludeIds={self}
          enabled={open}
          label={t("relations.byCard.card")}
          value={card}
          onChange={pickCard}
          disabled={busy}
          fullWidth
          size="small"
        />
        {!card && (ownType?.has_hierarchy || ownType?.has_successors) && (
          <Typography variant="caption" color="text.secondary">
            {t("relations.byCard.elsewhere")}
          </Typography>
        )}
        {card && (
          <Box>
            <Typography id="add-by-card-verbs" variant="subtitle2">
              {t("relations.byCard.how", { type: typeLabel(getType(card.type)) || card.type })}
            </Typography>
            <RadioGroup
              aria-labelledby="add-by-card-verbs"
              value={choice?.id ?? ""}
              onChange={(_, v) => {
                setPicked(v);
                setAttributes({});
              }}
            >
              {groupByPurpose(choices, (c) => c.rt).map(({ purpose, items }) => (
                <Box key={purpose} sx={{ mt: 1 }}>
                  <Typography variant="caption" color="text.secondary">
                    {t(`common:relationPurpose.${purpose}`)}
                  </Typography>
                  {items.map(({ id, rt, isSource, blocked }) => (
                    <FormControlLabel
                      key={id}
                      value={id}
                      disabled={busy || !!blocked}
                      control={<Radio size="small" />}
                      sx={{ display: "flex", alignItems: "flex-start", mr: 0 }}
                      label={
                        <Box sx={{ pt: 0.75 }}>
                          <Typography variant="body2" fontWeight={600}>
                            {relLabel(rt, !isSource)} {card.name}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {blocked ||
                              (rt.description
                                ? resolve(rt.description, rt.translations?.description)
                                : "")}
                          </Typography>
                        </Box>
                      }
                    />
                  ))}
                </Box>
              ))}
            </RadioGroup>
          </Box>
        )}
        {choice && hasEditableRelationAttributes(choice.rt) && (
          <RelationAttributesEditor
            relationType={choice.rt}
            value={attributes}
            onChange={setAttributes}
            compact
            disabled={busy}
          />
        )}
        {missing && (
          <Typography variant="caption" color="text.secondary">
            {t("relations.byCard.required")}
          </Typography>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={close}>{t("relations.doneAdding")}</Button>
        <Button variant="contained" onClick={add} disabled={busy || !choice || missing}>
          {t("common:actions.add")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
