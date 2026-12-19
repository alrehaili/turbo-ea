import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router";
import Alert from "@mui/material/Alert";
import TableContainer from "@mui/material/TableContainer";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import IconButton from "@mui/material/IconButton";
import Link from "@mui/material/Link";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import type { DmAttribute, DmContent, DmKey, DmOp } from "@/types";
import { reportedNativeType } from "./nativeType";
import KeyDialog from "./KeyDialog";
import { relationshipsReferencing } from "./keyRefs";
import LinkCardDialog from "./LinkCardDialog";
import CrossModelLinkDialog from "./CrossModelLinkDialog";
import { linkSpecFor, outgoingLinks } from "./crossModelLinks";

/** The POC's logical type list — mirrors ``semantic.LOGICAL_TYPES``. */
export const LOGICAL_TYPES = [
  "identifier",
  "text",
  "integer",
  "decimal",
  "money",
  "boolean",
  "date",
  "timestamp",
  "uuid",
  "binary",
];

interface Props {
  content: DmContent;
  entityId: string;
  readOnly: boolean;
  onRun: (ops: DmOp[]) => Promise<boolean> | void;
  onDirtyChange?: (dirty: boolean) => void;
  onAddRelationship: (childEntityId: string) => void;
}

/** A text field that issues one command on blur/Enter, never per keystroke. */
function CommitField({
  value,
  label,
  disabled,
  onCommit,
  showFullValue = false,
  onDirtyChange,
}: {
  value: string;
  label: string;
  disabled: boolean;
  onCommit: (v: string) => Promise<boolean> | void;
  onDirtyChange?: (dirty: boolean) => void;
  /** Show the whole value on hover, for a narrow column that may cut it. */
  showFullValue?: boolean;
}) {
  const { t } = useTranslation("diagrams");
  const [draft, setDraft] = useState(value);
  const [baseline, setBaseline] = useState(value);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const pending = useRef(false);
  const dirty = draft !== baseline;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const onDirtyRef = useRef(onDirtyChange);
  onDirtyRef.current = onDirtyChange;
  useEffect(() => {
    // Server refreshes must not replace a failed or still-uncommitted draft.
    if (!dirtyRef.current) { setDraft(value); setBaseline(value); }
  }, [value]);
  useEffect(() => { onDirtyRef.current?.(dirty); }, [dirty]);
  useEffect(() => () => onDirtyRef.current?.(false), []);
  const commit = async () => {
    if (pending.current || disabled) return;
    const next = draft.trim();
    if (!next || next === baseline) {
      setDraft(baseline);
      return;
    }
    pending.current = true;
    setStatus("saving");
    try {
      const saved = await onCommit(next);
      if (saved === false) setStatus("error");
      else { setDraft(next); setBaseline(next); setStatus("saved"); }
    } catch { setStatus("error"); }
    finally { pending.current = false; }
  };
  return (
    <Box sx={{ minWidth: 0 }}>
      <TextField
        size="small"
        variant="standard"
        value={draft}
        disabled={disabled || status === "saving"}
        error={status === "error"}
        slotProps={{ htmlInput: { "aria-label": label, dir: "auto", title: showFullValue ? draft : undefined } }}
        onChange={(e) => { setDraft(e.target.value); setStatus("idle"); }}
        onBlur={() => { if (status !== "error") void commit(); }}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); void commit(); }
          if (e.key === "Escape") { setDraft(value); setBaseline(value); setStatus("idle"); }
        }}
        fullWidth
      />
      <Box role="status" aria-live="polite" sx={{ minHeight: dirty || status !== "idle" ? 18 : 0 }}>
        {(dirty || status !== "idle") && <Typography variant="caption" color={status === "error" ? "error" : "text.secondary"}>
          {t(`dataModels.erdEditing.${status === "idle" ? "editing" : status}`)}
        </Typography>}
        {status === "error" && <Button size="small" onMouseDown={(e) => e.preventDefault()} onClick={() => void commit()}>{t("dataModels.retry")}</Button>}
      </Box>
    </Box>
  );
}

/**
 * Attribute grid + key editor for one entity. Every edit is a semantic command;
 * the PK column toggles membership of the entity's primary key (ordered by
 * attribute ordinal).
 */
export default function EntityEditor({ content, entityId, readOnly, onRun, onAddRelationship, onDirtyChange }: Props) {
  const { t } = useTranslation("diagrams");
  const physical = content.kind === "physical";
  const label = (logical: string, physicalKey: string) => t(physical ? `dataModels.physicalUi.${physicalKey}` : `dataModels.${logical}`);
  const [linking, setLinking] = useState(false);
  const [crossLinking, setCrossLinking] = useState(false);
  const linkSpec = linkSpecFor(content.kind);
  const [dirtyFields, setDirtyFields] = useState<Record<string, boolean>>({});
  const markDirty = useCallback((field: string, dirty: boolean) => {
    setDirtyFields((current) => current[field] === dirty ? current : { ...current, [field]: dirty });
  }, []);
  const dirty = Object.values(dirtyFields).some(Boolean);
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  const [attributeQuery, setAttributeQuery] = useState("");
  /** The row whose ⋮ menu is open. */
  const [rowMenu, setRowMenu] = useState<{ anchor: HTMLElement; attribute: DmAttribute; index: number } | null>(null);
  /** The alternate key being created (``"new"``) or edited. */
  const [keyEditing, setKeyEditing] = useState<DmKey | "new" | null>(null);
  const entity = content.entities.find((e) => e.id === entityId);
  if (!entity) return null;
  const attrs: DmAttribute[] = content.attributes
    .filter((a) => a.entity_id === entityId)
    .sort((a, b) => a.ordinal - b.ordinal);
  const pk = content.keys.find((k) => k.entity_id === entityId && k.kind === "primary");
  const pkSet = new Set(pk?.members ?? []);

  const togglePk = (aid: string) => {
    const next = attrs.map((a) => a.id).filter((id) => (id === aid ? !pkSet.has(id) : pkSet.has(id)));
    if (next.length === 0 && pk) onRun([{ op: "key.delete", id: pk.id }]);
    else
      onRun([
        {
          op: "key.set",
          ...(pk ? { id: pk.id } : {}),
          entity_id: entityId,
          kind: "primary",
          name: pk?.name ?? `PK_${entity.name}`,
          members: next,
        },
      ]);
  };

  const addAttribute = () =>
    onRun([
      {
        op: "attribute.create",
        entity_id: entityId,
        name: t(physical ? "dataModels.physicalUi.newColumnName" : "dataModels.newAttributeName", { n: attrs.length + 1 }),
        logical_type: "text",
        nullable: true,
      },
    ]);

  const move = (a: DmAttribute, delta: number) =>
    onRun([{ op: "attribute.move", id: a.id, ordinal: a.ordinal + delta }]);

  const rowAction = (act: () => void) => {
    setRowMenu(null);
    act();
  };

  const traces = content.traces.filter((tr) => tr.entity_id === entityId);
  const attrName = (id: string) => content.attributes.find((a) => a.id === id)?.name ?? "";
  const alternateKeys = content.keys.filter((k) => k.entity_id === entityId && k.kind === "alternate");
  return (
    <Stack spacing={1.5} sx={{ p: 1.5 }}>
      <Typography variant="caption" color="text.secondary">{t("dataModels.erdEditing.saveHelp")}</Typography>
      {dirty && <Alert severity="info" sx={{ py: 0 }}>{t("dataModels.erdEditing.draftHelp")}</Alert>}
      <CommitField
        onDirtyChange={(dirty) => markDirty("entity", dirty)}
        value={entity.name}
        label={label("entityName", "tableName")}
        disabled={readOnly}
        onCommit={(name) => onRun([{ op: "entity.update", id: entityId, name }])}
      />
      {physical && <Box>
        <Typography variant="caption" component="div">{t("dataModels.physicalUi.schema")}: {entity.namespace || t("dataModels.physicalUi.nativeMissing")}</Typography>
        {entity.source_ref?.fqn && <Typography variant="caption" component="div" sx={{ overflowWrap: "anywhere" }}>{t("dataModels.physicalUi.source")}: {entity.source_ref.fqn}</Typography>}
        <Typography variant="caption" color="text.secondary">{t("dataModels.physicalUi.typeHelp")}</Typography>
      </Box>}
      <TextField size="small" label={label("erdEditing.findAttribute", "findColumn")} value={attributeQuery} onChange={(e) => setAttributeQuery(e.target.value)} />
      <TableContainer sx={{ overflowX: "auto", maxHeight: "min(50vh, 560px)" }}>
      <Table
        size="small"
        aria-label={t(physical ? "dataModels.physicalUi.columnsOf" : "dataModels.attributesOf", { name: entity.name })}
        sx={{ tableLayout: "fixed", minWidth: physical ? 720 : 510, "& th, & td": { px: 0.75 }, "& th": { bgcolor: "background.paper" } }}
        stickyHeader
      >
        <TableHead>
          <TableRow>
            <TableCell align="center" sx={{ width: 40 }}>
              {/* Same abbreviation as the canvas badge; the full name is the tooltip. */}
              <abbr title={t("dataModels.badge.PK")}>PK</abbr>
            </TableCell>
            <TableCell sx={{ minWidth: 200 }}>{label("attribute", "column")}</TableCell>
            {physical && <TableCell sx={{ width: 180 }}>{t("dataModels.physicalUi.nativeType")}</TableCell>}
            <TableCell sx={{ width: 128 }}>{label("type", "logicalType")}</TableCell>
            <TableCell align="center" sx={{ width: 64 }}>
              {t("dataModels.erdEditing.nullable")}
            </TableCell>
            {/* One menu button per row: the name column keeps the width. */}
            <TableCell sx={{ width: 36 }} />
          </TableRow>
        </TableHead>
        <TableBody>
          {attrs.map((a, i) => (
            <TableRow key={a.id} sx={{ display: !attributeQuery.trim() || a.name.toLocaleLowerCase().includes(attributeQuery.trim().toLocaleLowerCase()) ? undefined : "none" }}>
              <TableCell align="center">
                <Checkbox
                  size="small"
                  checked={pkSet.has(a.id)}
                  disabled={readOnly || dirty}
                  onChange={() => togglePk(a.id)}
                  slotProps={{ input: { "aria-label": t("dataModels.inPrimaryKey", { name: a.name }) } }}
                />
              </TableCell>
              <TableCell>
                <CommitField
                  onDirtyChange={(dirty) => markDirty(a.id, dirty)}
                  value={a.name}
                  label={label("attributeName", "columnName")}
                  showFullValue
                  disabled={readOnly}
                  onCommit={(name) => onRun([{ op: "attribute.update", id: a.id, name }])}
                />
              </TableCell>
              {physical && <TableCell>
                <Typography variant="body2" component="div" dir="ltr" sx={{ fontFamily: "monospace", overflowWrap: "anywhere", color: reportedNativeType(a) ? "text.primary" : "text.secondary" }}>
                  {reportedNativeType(a) ?? t("dataModels.physicalUi.nativeMissing")}
                </Typography>
                {(["length", "precision", "scale"] as const).map((property) => {
                  const value = a.physical?.[property];
                  return typeof value === "number" || typeof value === "string" ? <Typography variant="caption" component="div" key={property}>
                    {t(`dataModels.physicalUi.${property}`)}: {String(value)}
                  </Typography> : null;
                })}
              </TableCell>}
              <TableCell>
                <TextField
                  select
                  fullWidth
                  variant="standard"
                  size="small"
                  value={a.logical_type}
                  disabled={readOnly || dirty}
                  slotProps={{ htmlInput: { "aria-label": label("type", "logicalType") } }}
                  onChange={(e) => onRun([{ op: "attribute.update", id: a.id, logical_type: e.target.value }])}
                >
                  {LOGICAL_TYPES.map((lt) => (
                    <MenuItem key={lt} value={lt} dir="ltr">
                      {lt}
                    </MenuItem>
                  ))}
                  {/* A reverse-engineered column keeps "unmapped" until someone picks a type. */}
                  {a.logical_type === "unmapped" && (
                    <MenuItem value="unmapped" disabled dir="ltr">
                      {physical ? t("dataModels.physicalUi.unmapped") : a.native_type ? `unmapped (${a.native_type})` : "unmapped"}
                    </MenuItem>
                  )}
                </TextField>
              </TableCell>
              <TableCell align="center">
                <Checkbox
                  size="small"
                  // Not reported by the source: neither ticked nor clear. A click decides it.
                  checked={a.nullable_known !== false && a.nullable}
                  indeterminate={a.nullable_known === false}
                  title={a.nullable_known === false ? t("dataModels.physical.nullUnknown") : undefined}
                  disabled={readOnly || dirty}
                  onChange={(e) => onRun([{ op: "attribute.update", id: a.id, nullable: e.target.checked }])}
                  slotProps={{ input: { "aria-label": t("dataModels.nullableOf", { name: a.name }) } }}
                />
              </TableCell>
              <TableCell align="center">
                <IconButton
                  size="small"
                  sx={{ p: 0.5 }}
                  disabled={readOnly || dirty}
                  aria-label={t(physical ? "dataModels.physicalUi.columnActions" : "dataModels.attributeActions", { name: a.name })}
                  aria-haspopup="menu"
                  onClick={(e) => setRowMenu({ anchor: e.currentTarget, attribute: a, index: i })}
                >
                  <MaterialSymbol icon="more_vert" size={16} />
                </IconButton>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      </TableContainer>
      <Menu
        open={rowMenu !== null}
        anchorEl={rowMenu?.anchor}
        onClose={() => setRowMenu(null)}
        slotProps={{ list: { dense: true } }}
      >
        {rowMenu && [
          <MenuItem key="up" disabled={rowMenu.index === 0} onClick={() => rowAction(() => move(rowMenu.attribute, -1))}>
            <ListItemIcon>
              <MaterialSymbol icon="arrow_upward" size={18} />
            </ListItemIcon>
            <ListItemText>{t("dataModels.moveUp")}</ListItemText>
          </MenuItem>,
          <MenuItem
            key="down"
            disabled={rowMenu.index === attrs.length - 1}
            onClick={() => rowAction(() => move(rowMenu.attribute, 1))}
          >
            <ListItemIcon>
              <MaterialSymbol icon="arrow_downward" size={18} />
            </ListItemIcon>
            <ListItemText>{t("dataModels.moveDown")}</ListItemText>
          </MenuItem>,
          <MenuItem
            key="delete"
            sx={{ color: "error.main" }}
            onClick={() => rowAction(() => onRun([{ op: "attribute.delete", id: rowMenu.attribute.id }]))}
          >
            <ListItemIcon sx={{ color: "inherit" }}>
              <MaterialSymbol icon="delete" size={18} />
            </ListItemIcon>
            <ListItemText>{label("deleteAttribute", "deleteColumn")}</ListItemText>
          </MenuItem>,
        ]}
      </Menu>
      <Stack direction="row" spacing={1}>
        <Button size="small" disabled={readOnly || dirty} startIcon={<MaterialSymbol icon="add" size={16} />} onClick={addAttribute}>
          {label("addAttribute", "addColumn")}
        </Button>
        <Button size="small" disabled={readOnly || dirty} startIcon={<MaterialSymbol icon="link" size={16} />} onClick={() => onAddRelationship(entityId)}>
          {t("dataModels.addRelationship")}
        </Button>
      </Stack>
      <Box>
        <Stack direction="row" alignItems="center">
          <Typography variant="overline" sx={{ flex: 1 }} id={`dm-ak-${entityId}`}>
            {t("dataModels.alternateKeys")}
          </Typography>
          <Button
            size="small"
            disabled={readOnly || attrs.length === 0}
            startIcon={<MaterialSymbol icon="add" size={16} />}
            onClick={() => setKeyEditing("new")}
          >
            {t("dataModels.addAlternateKey")}
          </Button>
        </Stack>
        {alternateKeys.length === 0 && (
          <Typography variant="body2" color="text.secondary">
            {t("dataModels.noAlternateKeys")}
          </Typography>
        )}
        <Stack component="ul" aria-labelledby={`dm-ak-${entityId}`} sx={{ listStyle: "none", m: 0, p: 0 }}>
          {alternateKeys.map((k) => {
            const usedBy = relationshipsReferencing(content, k.id);
            return (
              <Stack component="li" key={k.id} direction="row" alignItems="center" spacing={0.5}>
                <MaterialSymbol icon="key" size={16} />
                <Typography variant="body2" sx={{ flex: 1, minWidth: 0 }} noWrap dir="auto">
                  {k.name} ({k.members.map(attrName).join(", ")})
                </Typography>
                <IconButton
                  size="small"
                  disabled={readOnly || dirty}
                  aria-label={t("dataModels.editKey", { name: k.name })}
                  onClick={() => setKeyEditing(k)}
                >
                  <MaterialSymbol icon="edit" size={16} />
                </IconButton>
                <Tooltip
                  title={
                    usedBy.length
                      ? t("dataModels.keyInUse", { names: usedBy.map((r) => r.name).join(", ") })
                      : t("dataModels.deleteKey", { name: k.name })
                  }
                >
                  <span>
                    <IconButton
                      size="small"
                      disabled={readOnly || dirty || usedBy.length > 0}
                      aria-label={t("dataModels.deleteKey", { name: k.name })}
                      onClick={() => onRun([{ op: "key.delete", id: k.id }])}
                    >
                      <MaterialSymbol icon="delete" size={16} />
                    </IconButton>
                  </span>
                </Tooltip>
              </Stack>
            );
          })}
        </Stack>
      </Box>
      {keyEditing && (
        <KeyDialog
          content={content}
          entityId={entityId}
          keyToEdit={keyEditing === "new" ? undefined : keyEditing}
          readOnly={readOnly}
          onClose={() => setKeyEditing(null)}
          onApply={(ops) => {
            onRun(ops);
            setKeyEditing(null);
          }}
        />
      )}
      <Box>
        <Stack direction="row" alignItems="center">
          <Typography variant="overline" sx={{ flex: 1 }}>
            {t("dataModels.traces")}
          </Typography>
          <Button size="small" disabled={readOnly || dirty} startIcon={<MaterialSymbol icon="add_link" size={16} />} onClick={() => setLinking(true)}>
            {t("dataModels.linkToCard")}
          </Button>
        </Stack>
        {traces.length === 0 && (
          <Typography variant="body2" color="text.secondary">
            {t("dataModels.noTraces")}
          </Typography>
        )}
        {traces.map((tr) => (
          <Stack key={tr.id} direction="row" alignItems="center" spacing={0.5}>
            <MaterialSymbol icon="link" size={16} />
            <Typography variant="body2" sx={{ flex: 1, minWidth: 0 }} noWrap>
              <Link component={RouterLink} to={`/cards/${tr.card_id}`} dir="auto">
                {tr.card?.name}
              </Link>
              {" · "}
              {t(`dataModels.traceKind.${tr.mapping_kind}`, { defaultValue: tr.mapping_kind })}
            </Typography>
            <IconButton
              size="small"
              disabled={readOnly || dirty}
              aria-label={t("dataModels.unlinkCard", { name: tr.card?.name ?? "" })}
              onClick={() => onRun([{ op: "trace.delete", id: tr.id }])}
            >
              <MaterialSymbol icon="link_off" size={16} />
            </IconButton>
          </Stack>
        ))}
      </Box>
      {linkSpec && (
        <Box data-testid="dm-cross-model-links">
          <Stack direction="row" alignItems="center">
            <Typography variant="overline" sx={{ flex: 1 }}>
              {t("dataModels.setup.entityLinks")}
            </Typography>
            <Button
              size="small"
              disabled={readOnly || dirty}
              startIcon={<MaterialSymbol icon="account_tree" size={16} />}
              onClick={() => setCrossLinking(true)}
            >
              {t(`dataModels.crossLinks.add.${linkSpec.kind}`)}
            </Button>
          </Stack>
          {outgoingLinks(content, entityId).length === 0 && (
            <Typography variant="body2" color="text.secondary">
              {t(`dataModels.crossLinks.none.${linkSpec.kind}`)}
            </Typography>
          )}
          {outgoingLinks(content, entityId).map((lk) => {
            const name = lk.to_entity_name ?? t("dataModels.setup.missingEntity");
            const to = lk.to_revision_number
              ? `/data-models/${lk.to_model_id}/revisions/${lk.to_revision_number}`
              : `/data-models/${lk.to_model_id}`;
            return (
              <Stack key={lk.id} direction="row" alignItems="center" spacing={0.5}>
                <MaterialSymbol icon="account_tree" size={16} />
                <Typography variant="body2" sx={{ flex: 1, minWidth: 0 }} noWrap>
                  {t(`dataModels.setup.${lk.kind}`)}{" "}
                  <Link component={RouterLink} to={to} dir="auto">
                    {name}
                  </Link>
                  {lk.to_model?.name && <>{" · "}<bdi>{lk.to_model.name}</bdi></>}
                  {lk.to_revision_number
                    ? ` · ${t("dataModels.crossLinks.pinRevision", { number: lk.to_revision_number })}`
                    : ""}
                </Typography>
                <IconButton
                  size="small"
                  disabled={readOnly || dirty}
                  aria-label={t("dataModels.crossLinks.remove", { name })}
                  onClick={() => onRun([{ op: "link.delete", id: lk.id }])}
                >
                  <MaterialSymbol icon="link_off" size={16} />
                </IconButton>
              </Stack>
            );
          })}
        </Box>
      )}
      {crossLinking && linkSpec && (
        <CrossModelLinkDialog
          open
          content={content}
          entityId={entityId}
          spec={linkSpec}
          onClose={() => setCrossLinking(false)}
          onApply={(ops) => {
            onRun(ops);
            setCrossLinking(false);
          }}
        />
      )}
      {linking && (
        <LinkCardDialog
          open
          entityId={entityId}
          linkedCardIds={traces.map((tr) => tr.card_id)}
          onClose={() => setLinking(false)}
          onApply={(ops) => {
            onRun(ops);
            setLinking(false);
          }}
        />
      )}
      <Tooltip title={label("deleteEntityHint", "deleteTableHint")}>
        <span>
          <Button
            size="small"
            color="error"
            disabled={readOnly || dirty}
            startIcon={<MaterialSymbol icon="delete" size={16} />}
            onClick={() => onRun([{ op: "entity.delete", id: entityId, cascade: true }])}
          >
            {label("deleteEntity", "deleteTable")}
          </Button>
        </span>
      </Tooltip>
    </Stack>
  );
}
