/**
 * How an entity's attributes compare, by name, with those the inventory
 * records for its linked card. The model keeps no link per attribute, so this
 * is a reading aid: it says which names both have and offers the missing ones.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { api } from "@/api/client";
import { errorText } from "./workspace/commandErrors";
import type { DmAttribute, DmInventoryProposal, DmOp } from "@/types";
import type { InventoryMatch } from "./AttributeRow";

export type InventoryAttribute = DmInventoryProposal["attributes"][number];

const fold = (s: string) => s.trim().toLocaleLowerCase();

export function compareAttributes(attributes: DmAttribute[], inventory: InventoryAttribute[]) {
  const recorded = new Set(inventory.map((a) => fold(a.name)));
  const mine = new Set(attributes.map((a) => fold(a.name)));
  const matches: Record<string, InventoryMatch> = {};
  for (const a of attributes) matches[a.id] = recorded.has(fold(a.name)) ? "same" : "modelOnly";
  return { matches, missing: inventory.filter((a) => !mine.has(fold(a.name))) };
}

interface Props {
  modelId: string;
  entityId: string;
  /** The inventory card the entity is linked to. */
  cardId: string;
  attributes: DmAttribute[];
  inventory: InventoryAttribute[] | null;
  onLoaded: (inventory: InventoryAttribute[] | null) => void;
  /** Whether attributes may be added here. */
  canAdd: boolean;
  onRun: (ops: DmOp[]) => Promise<boolean> | void;
}

export default function InventoryAttributes({ modelId, entityId, cardId, attributes, inventory, onLoaded, canAdd, onRun }: Props) {
  const { t } = useTranslation("diagrams");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const found = await api.post<DmInventoryProposal[]>(`/data-models/${modelId}/inventory-proposal`, { card_ids: [cardId] });
      onLoaded(found[0]?.attributes ?? []);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  };
  const add = (rows: InventoryAttribute[]) =>
    onRun(
      rows.map((a) => ({
        op: "attribute.create",
        entity_id: entityId,
        name: a.name.trim(),
        logical_type: "text",
        nullable: true,
        definition: a.description || null,
      })),
    );
  if (!inventory) {
    return (
      <Box>
        <Button size="small" loading={loading} startIcon={<span aria-hidden="true"><MaterialSymbol icon="compare_arrows" size={16} /></span>} onClick={() => void load()}>
          {t("dataModels.attributeInventory.compare")}
        </Button>
        {error && <Alert severity="error">{error}</Alert>}
      </Box>
    );
  }
  const { matches, missing } = compareAttributes(attributes, inventory);
  const same = Object.values(matches).filter((m) => m === "same").length;
  return (
    <Alert severity="info" icon={false} onClose={() => onLoaded(null)} sx={{ "& .MuiAlert-message": { flex: 1, minWidth: 0 } }}>
      <Typography variant="body2">
        {t("dataModels.attributeInventory.summary", { same, modelOnly: attributes.length - same, missing: missing.length })}
      </Typography>
      <Typography variant="caption" color="text.secondary">{t("dataModels.attributeInventory.byName")}</Typography>
      {missing.map((a) => (
        <Stack key={a.card_id} direction="row" alignItems="center" spacing={1}>
          <Typography variant="body2" dir="auto" sx={{ flex: 1, minWidth: 0 }} noWrap>{a.name}</Typography>
          <Button size="small" disabled={!canAdd} aria-label={t("dataModels.attributeInventory.addNamed", { name: a.name })} onClick={() => void add([a])}>
            {t("dataModels.attributeInventory.add")}
          </Button>
        </Stack>
      ))}
      {missing.length > 1 && (
        <Button size="small" disabled={!canAdd} onClick={() => void add(missing)}>{t("dataModels.attributeInventory.addAll", { count: missing.length })}</Button>
      )}
    </Alert>
  );
}
