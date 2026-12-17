import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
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
import { reportedNativeType } from "./nativeType";
import type { DmContent, DmOp, DmRelationship } from "@/types";

/** The four Crow's Foot ends as (min, max). ``max`` null = many. */
const ENDS: { key: string; min: number; max: number | null }[] = [
  { key: "zero-one", min: 0, max: 1 },
  { key: "one-one", min: 1, max: 1 },
  { key: "zero-many", min: 0, max: null },
  { key: "one-many", min: 1, max: null },
];

/** One end as a select value: ``min:max`` with ``n`` for many. */
const endValue = (min: number, max: number | null) => `${min}:${max ?? "n"}`;
const parseEnd = (value: string): { min: number; max: number | null } => {
  const [min, max] = value.split(":");
  return { min: Number(min), max: max === "n" ? null : Number(max) };
};

/** Mapping value meaning "add a new column to the child for this key member". */
export const NEW_COLUMN = "__new__";

export interface RelationshipDraft {
  childEntityId: string;
  parentEntityId?: string;
  childAttributeId?: string;
  /** Set to edit this existing relationship instead of creating one. */
  relationshipId?: string;
}

interface Props {
  open: boolean;
  content: DmContent;
  draft: RelationshipDraft | null;
  onClose: () => void;
  onApply: (ops: DmOp[]) => void;
  /** Nothing can be applied (no permission, an archived model, an edit on its way). */
  readOnly?: boolean;
}

/** The FK mapping of an existing relationship, by position in its key. */
function initialMapping(content: DmContent, rel: DmRelationship | undefined): Record<number, string> {
  if (!rel) return {};
  const key = content.keys.find((k) => k.id === rel.referenced_key_id);
  if (!key) return Object.fromEntries(rel.fk.map((p, i) => [i, p.child_attribute_id]));
  const out: Record<number, string> = {};
  key.members.forEach((m, i) => {
    const pair = rel.fk.find((p) => p.parent_attribute_id === m);
    if (pair) out[i] = pair.child_attribute_id;
  });
  return out;
}

/**
 * Keyboard-operable relationship sheet: the accessible path that drag-to-connect
 * only pre-fills. Referenced/referencing wording instead of source/target; the
 * ordered mapping has one row per member of the chosen key, so a composite FK
 * is never invented from a single drag.
 */
export default function RelationshipDialog({ open, content, draft, onClose, onApply, readOnly = false }: Props) {
  const { t } = useTranslation("diagrams");
  // Editing: every field starts from the relationship as it is.
  const existing = draft?.relationshipId ? content.relationships.find((r) => r.id === draft.relationshipId) : undefined;
  const [parentId, setParentId] = useState(existing?.parent_entity_id ?? draft?.parentEntityId ?? "");
  const [keyId, setKeyId] = useState(existing?.referenced_key_id ?? "");
  const [mapping, setMapping] = useState<Record<number, string>>(() =>
    existing ? initialMapping(content, existing) : draft?.childAttributeId ? { 0: draft.childAttributeId } : {},
  );
  const [name, setName] = useState(existing?.name ?? "");
  const [parentEnd, setParentEnd] = useState(existing?.parent_min_known === false ? "unknown" : existing ? endValue(existing.parent_min, existing.parent_max) : "1:1");
  const [childEnd, setChildEnd] = useState(existing ? endValue(existing.child_min, existing.child_max) : "0:n");
  const [identifying, setIdentifying] = useState(existing?.identifying ?? false);
  // An end outside the four Crow's Foot shapes (min 2, say) is kept as it is.
  const endOptions = useMemo(() => {
    const out = ENDS.map((e) => ({ value: endValue(e.min, e.max), key: e.key as string | null }));
    for (const v of [parentEnd, childEnd]) if (!out.some((o) => o.value === v)) out.push({ value: v, key: null });
    return out;
  }, [parentEnd, childEnd]);

  const childId = existing?.child_entity_id ?? draft?.childEntityId ?? "";
  const entityName = (id: string) => {
    const entity = content.entities.find((e) => e.id === id);
    return entity ? (content.kind === "physical" && entity.namespace ? `${entity.namespace}.${entity.name}` : entity.name) : "";
  };
  const keys = content.keys.filter((k) => k.entity_id === parentId);
  const key = keys.find((k) => k.id === keyId) ?? keys.find((k) => k.kind === "primary");
  const childAttrs = useMemo(
    () => content.attributes.filter((a) => a.entity_id === childId).sort((a, b) => a.ordinal - b.ordinal),
    [content.attributes, childId],
  );
  const attrName = (id: string) => content.attributes.find((a) => a.id === id)?.name ?? "";
  const pe = parentEnd === "unknown" ? { min: existing?.parent_min ?? 0, max: existing?.parent_max ?? 1 } : parseEnd(parentEnd);
  const ce = parseEnd(childEnd);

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
  const physical = content.kind === "physical";
  const mappedColumns = key?.members.map((m, i) => mappedTo(i, m)).filter((id) => id !== NEW_COLUMN) ?? [];
  const duplicateMapping = new Set(mappedColumns).size !== mappedColumns.length;
  const newColumns = key?.members.filter((m, i) => mappedTo(i, m) === NEW_COLUMN) ?? [];
  const complete = !!key && !!name.trim() && !readOnly && !duplicateMapping;

  const apply = () => {
    if (!key || !complete) return;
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
          nullable: parentEnd === "unknown" || pe.min === 0,
          ...(parentEnd === "unknown" ? { nullable_known: false } : {}),
        });
      }
      return { child_attribute_id: child, parent_attribute_id: m };
    });
    // One command: the new columns and the relationship land together or not at all.
    onApply([
      ...created,
      {
        ...(existing ? { op: "relationship.update", id: existing.id } : { op: "relationship.create" }),
        name: name.trim(),
        parent_entity_id: parentId,
        child_entity_id: childId,
        ...(parentEnd === "unknown" ? {} : { parent_min: pe.min }),
        parent_max: pe.max,
        child_min: ce.min,
        child_max: ce.max,
        identifying,
        referenced_key_id: key.id,
        fk,
      },
    ]);
  };

  const endLabel = (value: string) => {
    if (value === "unknown") return t("dataModels.relationshipUi.unknownEnd");
    const known = endOptions.find((o) => o.value === value)?.key;
    if (known) return t(`dataModels.end.${known}`);
    const { min, max } = parseEnd(value);
    return t("dataModels.end.custom", { min, max: max ?? "*" });
  };
  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>{existing ? t("dataModels.editRelationship") : t("dataModels.addRelationship")}</DialogTitle>
      <DialogContent dividers>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, gap: 3 }}>
          <Stack spacing={2}>
            <Typography variant="subtitle1" component="h3">{t("dataModels.relationshipUi.meaning")}</Typography>
          <TextField label={t("dataModels.relationshipName")} value={name} onChange={(e) => setName(e.target.value)} autoFocus disabled={readOnly} />
          <TextField label={t(physical ? "dataModels.physicalUi.referencingTable" : "dataModels.referencingEntity")} value={entityName(childId)} disabled />
          <TextField
            select
            disabled={readOnly}
            label={t(physical ? "dataModels.physicalUi.referencedTable" : "dataModels.referencedEntity")}
            value={parentId}
            onChange={(e) => {
              setParentId(e.target.value);
              setKeyId("");
              setMapping({});
            }}
          >
            {content.entities.map((e) => (
              <MenuItem key={e.id} value={e.id} dir="auto">
                {entityName(e.id)}
              </MenuItem>
            ))}
          </TextField>
          <Stack direction={{ xs: "column", sm: "row", md: "column" }} spacing={2}>
            <TextField select disabled={readOnly} fullWidth label={t("dataModels.parentsPerChild", { child: entityName(childId) })} value={parentEnd} onChange={(e) => setParentEnd(e.target.value)}>
              {endOptions.map((o) => (
                <MenuItem key={o.value} value={o.value}>
                  {endLabel(o.value)}
                </MenuItem>
              ))}
            </TextField>
            <TextField select disabled={readOnly} fullWidth label={t("dataModels.childrenPerParent", { parent: entityName(parentId) })} value={childEnd} onChange={(e) => setChildEnd(e.target.value)}>
              {endOptions.filter((o) => o.value !== "unknown").map((o) => (
                <MenuItem key={o.value} value={o.value}>
                  {endLabel(o.value)}
                </MenuItem>
              ))}
            </TextField>
          </Stack>
          <FormControlLabel control={<Checkbox disabled={readOnly} checked={identifying} onChange={(e) => setIdentifying(e.target.checked)} />} label={t("dataModels.identifying")} />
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
          <Stack spacing={2}>
            <Typography variant="subtitle1" component="h3">{t("dataModels.relationshipUi.mapping")}</Typography>
            <Typography variant="body2" color="text.secondary">{t(physical ? "dataModels.physicalUi.mappingHelp" : "dataModels.relationshipUi.mappingHelp")}</Typography>
          {parentId && keys.length === 0 && <Alert severity="warning">{t("dataModels.noKeyOnParent")}</Alert>}
          {keys.length > 0 && (
            <TextField
              select
              disabled={readOnly}
              label={t("dataModels.referencedKey")}
              value={key?.id ?? ""}
              onChange={(e) => {
                setKeyId(e.target.value);
                // The mapping is one row per member of the key: a new key starts it over.
                setMapping({});
              }}
            >
              {keys.map((k) => (
                <MenuItem key={k.id} value={k.id} dir="auto">
                  {k.name} · {t(`dataModels.keyKind.${k.kind}`)} ({k.members.map(attrName).join(", ")})
                </MenuItem>
              ))}
            </TextField>
          )}
          {key?.members.map((m, i) => (
            <Box key={m}>
            <TextField
              fullWidth
              select
              disabled={readOnly}
              label={t("dataModels.mapsTo", { attribute: attrName(m), position: i + 1 })}
              value={mappedTo(i, m)}
              onChange={(e) => setMapping({ ...mapping, [i]: e.target.value })}
            >
              <MenuItem value={NEW_COLUMN} dir="auto">
                {t("dataModels.newFkColumn", { name: newColumnName(m) })}
              </MenuItem>
              {childAttrs.map((a) => (
                <MenuItem key={a.id} value={a.id} dir="auto">
                  {a.name} · {physical ? (reportedNativeType(a) ?? t("dataModels.physicalUi.nativeMissing")) : a.logical_type}
                </MenuItem>
              ))}
            </TextField>
            <Typography variant="caption" component="div" dir="auto" sx={{ mt: 0.5, overflowWrap: "anywhere", fontFamily: "monospace" }}>
              {entityName(childId)}.{mappedTo(i, m) === NEW_COLUMN ? newColumnName(m) : attrName(mappedTo(i, m))} → {entityName(parentId)}.{attrName(m)}
            </Typography>
            </Box>
          ))}

            {duplicateMapping && <Alert severity="error">{t("dataModels.relationshipUi.duplicateMapping")}</Alert>}
            {newColumns.length > 0 && <Alert severity="info">{t("dataModels.relationshipUi.newColumns", { columns: newColumns.map(newColumnName).join(", ") })}</Alert>}
          </Stack>
        </Box>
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
