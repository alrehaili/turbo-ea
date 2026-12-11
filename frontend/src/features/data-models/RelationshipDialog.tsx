import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import type { DmContent, DmOp } from "@/types";

/** The four Crow's Foot ends as (min, max). ``max`` null = many. */
const ENDS: { key: string; min: number; max: number | null }[] = [
  { key: "zero-one", min: 0, max: 1 },
  { key: "one-one", min: 1, max: 1 },
  { key: "zero-many", min: 0, max: null },
  { key: "one-many", min: 1, max: null },
];

export interface RelationshipDraft {
  childEntityId: string;
  parentEntityId?: string;
  childAttributeId?: string;
}

interface Props {
  open: boolean;
  content: DmContent;
  draft: RelationshipDraft | null;
  onClose: () => void;
  onApply: (ops: DmOp[]) => void;
}

/**
 * Keyboard-operable relationship sheet: the accessible path that drag-to-connect
 * only pre-fills. Referenced/referencing wording instead of source/target; the
 * ordered mapping has one row per member of the chosen key, so a composite FK
 * is never invented from a single drag.
 */
export default function RelationshipDialog({ open, content, draft, onClose, onApply }: Props) {
  const { t } = useTranslation("diagrams");
  const [parentId, setParentId] = useState(draft?.parentEntityId ?? "");
  const [keyId, setKeyId] = useState("");
  const [mapping, setMapping] = useState<Record<number, string>>(
    draft?.childAttributeId ? { 0: draft.childAttributeId } : {},
  );
  const [name, setName] = useState("");
  const [parentEnd, setParentEnd] = useState("one-one");
  const [childEnd, setChildEnd] = useState("zero-many");
  const [identifying, setIdentifying] = useState(false);

  const childId = draft?.childEntityId ?? "";
  const entityName = (id: string) => content.entities.find((e) => e.id === id)?.name ?? "";
  const keys = content.keys.filter((k) => k.entity_id === parentId);
  const key = keys.find((k) => k.id === keyId) ?? keys.find((k) => k.kind === "primary");
  const childAttrs = useMemo(
    () => content.attributes.filter((a) => a.entity_id === childId).sort((a, b) => a.ordinal - b.ordinal),
    [content.attributes, childId],
  );
  const attrName = (id: string) => content.attributes.find((a) => a.id === id)?.name ?? "";
  const pe = ENDS.find((e) => e.key === parentEnd)!;
  const ce = ENDS.find((e) => e.key === childEnd)!;
  const complete = !!key && key.members.every((_, i) => !!mapping[i]) && !!name.trim();

  const apply = () => {
    if (!key) return;
    onApply([
      {
        op: "relationship.create",
        name: name.trim(),
        parent_entity_id: parentId,
        child_entity_id: childId,
        parent_min: pe.min,
        parent_max: pe.max,
        child_min: ce.min,
        child_max: ce.max,
        identifying,
        referenced_key_id: key.id,
        fk: key.members.map((m, i) => ({ child_attribute_id: mapping[i], parent_attribute_id: m })),
      },
    ]);
  };

  const endLabel = (k: string) => t(`dataModels.end.${k}`);
  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{t("dataModels.addRelationship")}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField label={t("dataModels.relationshipName")} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          <TextField label={t("dataModels.referencingEntity")} value={entityName(childId)} disabled />
          <TextField
            select
            label={t("dataModels.referencedEntity")}
            value={parentId}
            onChange={(e) => {
              setParentId(e.target.value);
              setKeyId("");
            }}
          >
            {content.entities.map((e) => (
              <MenuItem key={e.id} value={e.id} dir="auto">
                {e.name}
              </MenuItem>
            ))}
          </TextField>
          {parentId && keys.length === 0 && <Alert severity="warning">{t("dataModels.noKeyOnParent")}</Alert>}
          {keys.length > 0 && (
            <TextField select label={t("dataModels.referencedKey")} value={key?.id ?? ""} onChange={(e) => setKeyId(e.target.value)}>
              {keys.map((k) => (
                <MenuItem key={k.id} value={k.id}>
                  {k.name} ({k.members.map(attrName).join(", ")})
                </MenuItem>
              ))}
            </TextField>
          )}
          {key?.members.map((m, i) => (
            <TextField
              key={m}
              select
              label={t("dataModels.mapsTo", { attribute: attrName(m), position: i + 1 })}
              value={mapping[i] ?? ""}
              onChange={(e) => setMapping({ ...mapping, [i]: e.target.value })}
            >
              {childAttrs.map((a) => (
                <MenuItem key={a.id} value={a.id} dir="auto">
                  {a.name} · {a.logical_type}
                </MenuItem>
              ))}
            </TextField>
          ))}
          <Stack direction="row" spacing={2}>
            <TextField select fullWidth label={t("dataModels.parentsPerChild", { child: entityName(childId) })} value={parentEnd} onChange={(e) => setParentEnd(e.target.value)}>
              {ENDS.map((e) => (
                <MenuItem key={e.key} value={e.key}>
                  {endLabel(e.key)}
                </MenuItem>
              ))}
            </TextField>
            <TextField select fullWidth label={t("dataModels.childrenPerParent", { parent: entityName(parentId) })} value={childEnd} onChange={(e) => setChildEnd(e.target.value)}>
              {ENDS.map((e) => (
                <MenuItem key={e.key} value={e.key}>
                  {endLabel(e.key)}
                </MenuItem>
              ))}
            </TextField>
          </Stack>
          <FormControlLabel control={<Checkbox checked={identifying} onChange={(e) => setIdentifying(e.target.checked)} />} label={t("dataModels.identifying")} />
          {parentId && (
            <Typography variant="body2" color="text.secondary">
              {t("dataModels.reading", {
                child: entityName(childId),
                parent: entityName(parentId),
                parentEnd: endLabel(parentEnd),
                childEnd: endLabel(childEnd),
              })}
            </Typography>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("dataModels.cancel")}</Button>
        <Button variant="contained" disabled={!complete} onClick={apply}>
          {t("dataModels.apply")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
