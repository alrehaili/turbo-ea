import { useState } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Typography from "@mui/material/Typography";
import CardMultiPicker, { type PickedCard } from "@/components/CardMultiPicker";
import MaterialSymbol from "@/components/MaterialSymbol";
import { fetchCardsByIdsLenient } from "@/api/cardsByIds";
import { useAbortableEffect } from "@/hooks/useLatestRequest";

interface Props {
  value: string[];
  onChange: (ids: string[]) => void;
}

/**
 * The cards a diagram record is linked to. They are a reference on the record
 * and draw nothing; the text under the field says so, because the same cards
 * can also be placed on the canvas from the editor.
 */
export default function LinkedCardsField({ value, onChange }: Props) {
  const { t } = useTranslation(["diagrams", "common"]);
  const [open, setOpen] = useState(false);
  const [known, setKnown] = useState<Map<string, PickedCard>>(new Map());
  const missing = value.filter((id) => !known.has(id));
  const missingKey = missing.join(",");

  // Names of the cards the diagram already carries.
  useAbortableEffect(
    async ({ signal, isCurrent }) => {
      if (!missingKey) return;
      const { cards } = await fetchCardsByIdsLenient(missingKey.split(","), { signal });
      if (!isCurrent() || cards.length === 0) return;
      setKnown((prev) => new Map([...prev, ...cards.map((c) => [c.id, c] as const)]));
    },
    [missingKey],
  );

  return (
    <Box role="group" aria-label={t("gallery.linkedCards")}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <Typography variant="subtitle2" sx={{ flex: 1 }}>
          {t("gallery.linkedCards")}
        </Typography>
        <Button size="small" startIcon={<MaterialSymbol icon="add_link" size={18} />} onClick={() => setOpen(true)}>
          {t("gallery.chooseLinkedCards")}
        </Button>
      </Box>
      {value.length > 0 && (
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, my: 0.5, maxHeight: 120, overflowY: "auto" }}>
          {value.map((id) => {
            const name = known.get(id)?.name;
            return (
              <Chip
                key={id}
                size="small"
                label={name ? <bdi>{name}</bdi> : t("common:labels.loading")}
                onDelete={() => onChange(value.filter((x) => x !== id))}
              />
            );
          })}
        </Box>
      )}
      <Typography variant="caption" color="text.secondary" component="p" sx={{ m: 0 }}>
        {t("gallery.linkedCardsHelperText")}
      </Typography>
      <CardMultiPicker
        open={open}
        onClose={() => setOpen(false)}
        value={value}
        initialOptions={value.flatMap((id) => known.get(id) ?? [])}
        title={t("gallery.linkedCards")}
        helperText={t("gallery.linkedCardsHelperText")}
        applyLabel={(count) => t("gallery.linkSelected", { count })}
        onChange={(ids, picked) => {
          setKnown((prev) => new Map([...prev, ...picked.map((c) => [c.id, c] as const)]));
          onChange(ids);
        }}
      />
    </Box>
  );
}
