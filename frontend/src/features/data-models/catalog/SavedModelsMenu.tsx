/**
 * The models already saved from the open schema, one click away, so nobody
 * draws and saves the same tables a second time without knowing.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router";
import Button from "@mui/material/Button";
import ListItemText from "@mui/material/ListItemText";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useDateFormat } from "@/hooks/useDateFormat";
import type { DmModelSummary } from "@/types";

interface Props {
  connection: string;
  /** ``service.database.schema``, as the catalog names it. */
  schemaFqn: string;
}

export function savedFrom(models: DmModelSummary[], connection: string, schemaFqn: string): DmModelSummary[] {
  return models.filter(
    ({ source }) =>
      source?.connection === connection &&
      [source.service, source.database, source.schema].filter(Boolean).join(".") === schemaFqn,
  );
}

export default function SavedModelsMenu({ connection, schemaFqn }: Props) {
  const { t } = useTranslation("diagrams");
  const { formatDate } = useDateFormat();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const { data } = useApiQuery<DmModelSummary[]>("/data-models");
  const saved = savedFrom(data ?? [], connection, schemaFqn);
  if (!saved.length) return null;
  return (
    <>
      <Button
        size="small"
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        startIcon={<span aria-hidden="true"><MaterialSymbol icon="database" size={16} /></span>}
        onClick={(e) => setAnchor(e.currentTarget)}
      >
        {t("dataModels.catalog.savedModels", { count: saved.length })}
      </Button>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}>
        {saved.map((m) => (
          <MenuItem key={m.id} component={RouterLink} to={`/data-models/${m.id}`}>
            <ListItemText
              primary={m.name}
              secondary={m.source?.fetched_at ? t("dataModels.catalog.savedReadOn", { date: formatDate(m.source.fetched_at) }) : undefined}
              slotProps={{ primary: { dir: "auto" } }}
            />
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}
