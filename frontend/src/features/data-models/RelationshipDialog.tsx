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

/** Mapping value meaning "add a new column to the child for this key member". */
export const NEW_COLUMN = "__new__";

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

  /** The column a new FK member would get: the key member's name, unless taken. */
  const newColumnName = (memberId: string) => {
    const base = attrName(memberId);
    const taken = new Set(childAttrs.map((a) => a.name.toLowerCase()));
    if (!taken.has(base.toLowerCase())) return base;
    const prefixed = `${entityName(parentId)}_${base}`.toLowerCase().replace(/\s+/g, "_");
    let candidate = prefixed;
    for (let n = 2; taken.has(candidate.toLowerCase()); n++) candidate = `${prefixed}_${n}`;
    return candidate;
  };
  /**
   * The child's own primary-key columns. A same-named one is not a foreign key
   * (every entity has an `id`): mapping onto it would make the child's identity
   * the parent's, so only an identifying relationship may take it.
   */
  const childPk = useMemo(
    () => new Set(content.keys.find((k) => k.entity_id === childId && k.kind === "primary")?.members ?? []),
    [content.keys, childId],
  );
  /**
   * Picked column, else a child column named like the key member (`id`) that
   * is not the child's own PK, else one named for the parent (`customer_id`),
   * else a new column.
   */
  const mappedTo = (i: number, memberId: string) => {
    if (mapping[i]) return mapping[i];
    const base = attrName(memberId).toLowerCase();
    const prefixed = `${entityName(parentId)}_${base}`.toLowerCase().replace(/\s+/g, "_");
    const free = childAttrs.filter((a) => identifying || !childPk.has(a.id));
    return (
      free.find((a) => a.name.toLowerCase() === base)?.id ??
      childAttrs.find((a) => a.name.toLowerCase().replace(/\s+/g, "_") === prefixed)?.id ??
      NEW_COLUMN
    );
  };
  const complete = !!key && !!name.trim();

  const apply = () => {
    if (!key) return;
    const created: DmOp[] = [];
    const fk = key.members.map((m, i) => {
      let child = mappedTo(i, m);
      if (child === NEW_COLUMN) {
        const parentAttr = content.attributes.find((a) => a.id === m);
        child = crypto.randomUUID();
        created.push({
          op: "attribute.create",
          id: child,
          entity_id: childId,
          name: newColumnName(m),
          logical_type: parentAttr?.logical_type ?? "text",
          // A mandatory parent needs a mandatory column (DM_FK_MANDATORY_NULLABLE).
          nullable: pe.min === 0,
        });
      }
      return { child_attribute_id: child, parent_attribute_id: m };
    });
    // One command: the new columns and the relationship land together or not at all.
    onApply([
      ...created,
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
        fk,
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
              value={mappedTo(i, m)}
              onChange={(e) => setMapping({ ...mapping, [i]: e.target.value })}
            >
              <MenuItem value={NEW_COLUMN} dir="auto">
                {t("dataModels.newFkColumn", { name: newColumnName(m) })}
              </MenuItem>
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
