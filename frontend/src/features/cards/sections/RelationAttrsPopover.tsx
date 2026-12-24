import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Popover from "@mui/material/Popover";
import Typography from "@mui/material/Typography";
import { api } from "@/api/client";
import { useTrackOwnCardWrite } from "@/features/cards/ownCardWrite";
import type { Relation, RelationType } from "@/types";
import RelationAttributesEditor, { type RelationAttributes } from "./RelationAttributesEditor";

/** Edits the attributes of one stored relation. */
export default function RelationAttrsPopover({
  anchorEl,
  open,
  onClose,
  rt,
  relation,
  onSaved,
}: {
  anchorEl: HTMLElement | null;
  open: boolean;
  onClose: () => void;
  rt: RelationType;
  relation: Relation;
  onSaved: (updated: Relation) => void;
}) {
  const { t } = useTranslation(["cards", "common"]);
  const trackOwnWrite = useTrackOwnCardWrite();
  const [draft, setDraft] = useState<RelationAttributes>(
    (relation.attributes as RelationAttributes) ?? {},
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setDraft((relation.attributes as RelationAttributes) ?? {});
      setError("");
    }
  }, [open, relation.attributes]);

  const handleSave = async () => {
    setSaving(true);
    setError("");
    try {
      const updated = await trackOwnWrite(() => api.patch<Relation>(`/relations/${relation.id}`, {
        attributes: draft,
      }));
      onSaved(updated);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common:errors.generic"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Popover
      open={open}
      anchorEl={anchorEl}
      onClose={onClose}
      anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
      slotProps={{ paper: { sx: { p: 2, minWidth: 280 } } }}
    >
      <Typography variant="caption" fontWeight={600} sx={{ display: "block", mb: 1 }}>
        {t(
          (rt.attributes_schema ?? []).some((f) => f.required)
            ? "relations.editAttributes"
            : "relations.optionalDetails",
        )}
      </Typography>
      {error && (
        <Alert severity="error" sx={{ mb: 1 }} onClose={() => setError("")}>
          {error}
        </Alert>
      )}
      <RelationAttributesEditor
        relationType={rt}
        value={draft}
        onChange={setDraft}
        compact
        disabled={saving}
      />
      <Box sx={{ display: "flex", justifyContent: "flex-end", gap: 1, mt: 1.5 }}>
        <Button size="small" onClick={onClose} disabled={saving}>
          {t("common:actions.cancel")}
        </Button>
        <Button size="small" variant="contained" onClick={handleSave} disabled={saving}>
          {t("common:actions.save")}
        </Button>
      </Box>
    </Popover>
  );
}
