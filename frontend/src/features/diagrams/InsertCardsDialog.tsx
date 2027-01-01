import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import CardMultiPicker, { type PickedCard } from "@/components/CardMultiPicker";
import { useMetamodel } from "@/hooks/useMetamodel";
import type { CardType } from "@/types";

export type InsertMode = "multi" | "single";

interface Props {
  open: boolean;
  /** "multi" lets the user pick many cards via checkboxes (default).
   *  "single" closes the dialog as soon as one is picked — used for the
   *  Change-Linked-Card and Link-to-Existing-Card flows. */
  mode?: InsertMode;
  onClose: () => void;
  onInsert: (
    cards: PickedCard[],
    cardTypeKeysByCardId: Map<string, CardType>,
    options: InsertOptions,
  ) => void;
  /** Cards on the page already: listed, but not offered a second time. */
  placedCardIds?: ReadonlySet<string>;
}

export interface InsertOptions {
  /** Also draw the relations the inventory already holds for these cards. */
  showRelations: boolean;
}

/**
 * The diagram's Insert-Cards dialog — a thin adapter over the shared
 * `CardMultiPicker`.
 *
 * This used to be its own browser with its own selection model, which is
 * exactly how it acquired a bug the scope picker had already fixed: it kept a
 * bare id `Set` and resolved it against `useCardSearch`'s results, so ticking
 * a card, switching type or typing, and hitting Insert dropped the first pick
 * without a word. Sharing the picker removes the divergence rather than
 * patching the symptom.
 *
 * The card-type map it hands the editor is built here: the picker deals in
 * cards, and only the diagram needs the type's colour and icon to draw a
 * shape.
 */
export default function InsertCardsDialog({ open, mode = "multi", onClose, onInsert, placedCardIds }: Props) {
  const { t } = useTranslation(["diagrams", "common"]);
  const { types } = useMetamodel();
  const typeMap = useMemo(() => new Map(types.map((tp) => [tp.key, tp] as const)), [types]);

  const [showRelations, setShowRelations] = useState(true);
  useEffect(() => {
    if (open) setShowRelations(true);
  }, [open]);

  const handleChange = useCallback(
    (_ids: string[], picked: PickedCard[]) => {
      if (picked.length === 0) return;
      const byCard = new Map<string, CardType>();
      for (const c of picked) {
        const ct = typeMap.get(c.type);
        if (ct) byCard.set(c.id, ct);
      }
      onInsert(picked, byCard, { showRelations });
    },
    [typeMap, onInsert, showRelations],
  );

  return (
    <CardMultiPicker
      open={open}
      mode={mode}
      onClose={onClose}
      // Insert always starts from an empty basket — the dialog is a way of
      // adding cards to the canvas, never of editing what is already on it.
      value={[]}
      onChange={handleChange}
      showSelectAll
      title={mode === "multi" ? t("insertDialog.titleMulti") : t("insertDialog.titleSingle")}
      helperText={mode === "multi" ? t("insertDialog.helper") : undefined}
      lockedIds={mode === "multi" ? placedCardIds : undefined}
      lockedLabel={t("insertDialog.alreadyPlaced")}
      footer={
        <FormControlLabel
          control={
            <Checkbox
              size="small"
              checked={showRelations}
              onChange={(e) => setShowRelations(e.target.checked)}
            />
          }
          label={t("insertDialog.showRelations")}
          slotProps={{ typography: { variant: "body2" } }}
        />
      }
      applyLabel={(count) => t("insertDialog.insertSelected", { count })}
    />
  );
}
