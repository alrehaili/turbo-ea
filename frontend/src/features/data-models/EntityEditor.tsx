import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router";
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
import KeyDialog from "./KeyDialog";
import { relationshipsReferencing } from "./keyRefs";
import LinkCardDialog from "./LinkCardDialog";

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
  onRun: (ops: DmOp[]) => void;
  onAddRelationship: (childEntityId: string) => void;
}

/** A text field that issues one command on blur/Enter, never per keystroke. */
function CommitField({
  value,
  label,
  disabled,
  onCommit,
  showFullValue = false,
}: {
  value: string;
  label: string;
  disabled: boolean;
  onCommit: (v: string) => void;
  /** Show the whole value on hover, for a narrow column that may cut it. */
  showFullValue?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => {
    if (draft.trim() && draft.trim() !== value) onCommit(draft.trim());
    else setDraft(value);
  };
  return (
    <TextField
      size="small"
      variant="standard"
      value={draft}
      disabled={disabled}
      slotProps={{ htmlInput: { "aria-label": label, dir: "auto", title: showFullValue ? value : undefined } }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") setDraft(value);
      }}
      fullWidth
    />
  );
}

/**
 * Attribute grid + key editor for one entity. Every edit is a semantic command;
 * the PK column toggles membership of the entity's primary key (ordered by
 * attribute ordinal).
 */
export default function EntityEditor({ content, entityId, readOnly, onRun, onAddRelationship }: Props) {
  const { t } = useTranslation("diagrams");
  const [linking, setLinking] = useState(false);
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
        name: t("dataModels.newAttributeName", { n: attrs.length + 1 }),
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
      <CommitField
        value={entity.name}
        label={t("dataModels.entityName")}
        disabled={readOnly}
        onCommit={(name) => onRun([{ op: "entity.update", id: entityId, name }])}
      />
      {/* Fixed layout so the table fits the side panel; the name column takes the rest. */}
      <Table
        size="small"
        aria-label={t("dataModels.attributesOf", { name: entity.name })}
        sx={{ tableLayout: "fixed", "& th, & td": { px: 0.5 } }}
      >
        <TableHead>
          <TableRow>
            <TableCell align="center" sx={{ width: 40 }}>
              {/* Same abbreviation as the canvas badge; the full name is the tooltip. */}
              <abbr title={t("dataModels.badge.PK")}>PK</abbr>
            </TableCell>
            <TableCell>{t("dataModels.attribute")}</TableCell>
            <TableCell sx={{ width: 96 }}>{t("dataModels.type")}</TableCell>
            <TableCell align="center" sx={{ width: 44 }}>
              {t("dataModels.nullable")}
            </TableCell>
            {/* One menu button per row: the name column keeps the width. */}
            <TableCell sx={{ width: 36 }} />
          </TableRow>
        </TableHead>
        <TableBody>
          {attrs.map((a, i) => (
            <TableRow key={a.id}>
              <TableCell align="center">
                <Checkbox
                  size="small"
                  checked={pkSet.has(a.id)}
                  disabled={readOnly}
                  onChange={() => togglePk(a.id)}
                  slotProps={{ input: { "aria-label": t("dataModels.inPrimaryKey", { name: a.name }) } }}
                />
              </TableCell>
              <TableCell>
                <CommitField
                  value={a.name}
                  label={t("dataModels.attributeName")}
                  showFullValue
                  disabled={readOnly}
                  onCommit={(name) => onRun([{ op: "attribute.update", id: a.id, name }])}
                />
              </TableCell>
              <TableCell>
                <TextField
                  select
                  fullWidth
                  variant="standard"
                  size="small"
                  value={a.logical_type}
                  disabled={readOnly}
                  slotProps={{ htmlInput: { "aria-label": t("dataModels.type") } }}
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
                      {a.native_type ? `unmapped (${a.native_type})` : "unmapped"}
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
                  disabled={readOnly}
                  onChange={(e) => onRun([{ op: "attribute.update", id: a.id, nullable: e.target.checked }])}
                  slotProps={{ input: { "aria-label": t("dataModels.nullableOf", { name: a.name }) } }}
                />
              </TableCell>
              <TableCell align="center">
                <IconButton
                  size="small"
                  sx={{ p: 0.5 }}
                  disabled={readOnly}
                  aria-label={t("dataModels.attributeActions", { name: a.name })}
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
            <ListItemText>{t("dataModels.deleteAttribute")}</ListItemText>
          </MenuItem>,
        ]}
      </Menu>
      <Stack direction="row" spacing={1}>
        <Button size="small" disabled={readOnly} startIcon={<MaterialSymbol icon="add" size={16} />} onClick={addAttribute}>
          {t("dataModels.addAttribute")}
        </Button>
        <Button size="small" disabled={readOnly} startIcon={<MaterialSymbol icon="link" size={16} />} onClick={() => onAddRelationship(entityId)}>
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
                  disabled={readOnly}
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
                      disabled={readOnly || usedBy.length > 0}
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
          <Button size="small" disabled={readOnly} startIcon={<MaterialSymbol icon="add_link" size={16} />} onClick={() => setLinking(true)}>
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
              disabled={readOnly}
              aria-label={t("dataModels.unlinkCard", { name: tr.card?.name ?? "" })}
              onClick={() => onRun([{ op: "trace.delete", id: tr.id }])}
            >
              <MaterialSymbol icon="link_off" size={16} />
            </IconButton>
          </Stack>
        ))}
      </Box>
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
      <Tooltip title={t("dataModels.deleteEntityHint")}>
        <span>
          <Button
            size="small"
            color="error"
            disabled={readOnly}
            startIcon={<MaterialSymbol icon="delete" size={16} />}
            onClick={() => onRun([{ op: "entity.delete", id: entityId, cascade: true }])}
          >
            {t("dataModels.deleteEntity")}
          </Button>
        </span>
      </Tooltip>
    </Stack>
  );
}
