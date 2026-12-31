/**
 * One attribute or column: a compact row (key, name, type, nullable) and,
 * opened, its description and — in a physical design — its native type,
 * length, precision and scale. The panel never scrolls sideways for them.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Checkbox from "@mui/material/Checkbox";
import IconButton from "@mui/material/IconButton";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TableCell from "@mui/material/TableCell";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import type { DmAttribute, DmOp } from "@/types";
import CommitField from "./CommitField";
import { LOGICAL_TYPES } from "./logicalTypes";
import { reportedNativeType } from "./nativeType";

export type InventoryMatch = "same" | "modelOnly";

interface Props {
  attribute: DmAttribute;
  physical: boolean;
  /** Read from a source: its structure is shown, not edited. */
  locked: boolean;
  readOnly: boolean;
  /** Another field of the panel holds an unsaved draft: one-click changes wait. */
  dirty: boolean;
  hidden: boolean;
  inPrimaryKey: boolean;
  inAlternateKey: boolean;
  foreignKey: boolean;
  /** How the name compares with the linked card's attributes, once compared. */
  match?: InventoryMatch;
  onTogglePk: () => void;
  onMenu: (anchor: HTMLElement) => void;
  onRun: (ops: DmOp[]) => Promise<boolean> | void;
  onDirty: (field: string, dirty: boolean) => void;
}

const NUMBERS = ["length", "precision", "scale"] as const;

export default function AttributeRow({
  attribute: a,
  physical,
  locked,
  readOnly,
  dirty,
  hidden,
  inPrimaryKey,
  inAlternateKey,
  foreignKey,
  match,
  onTogglePk,
  onMenu,
  onRun,
  onDirty,
}: Props) {
  const { t } = useTranslation("diagrams");
  const [open, setOpen] = useState(false);
  /** Kept mounted once opened, so a failed draft survives folding the row. */
  const [opened, setOpened] = useState(false);
  const native = reportedNativeType(a);
  const update = (change: Record<string, unknown>) => onRun([{ op: "attribute.update", id: a.id, ...change }]);
  const toggle = () => {
    setOpen(!open);
    setOpened(true);
  };
  const typeLabel = t(physical ? "dataModels.physicalUi.logicalType" : "dataModels.type");
  const marks = [foreignKey && "FK", inAlternateKey && "AK"].filter((m): m is string => !!m);
  const nullableLocked = locked && a.nullable_known !== false;

  return (
    <>
      <TableRow style={{ display: hidden ? "none" : undefined }} sx={{ "& > td": { borderBottom: open ? 0 : undefined } }}>
        <TableCell align="center">
          <Checkbox
            size="small"
            sx={{ p: 0.5 }}
            checked={inPrimaryKey}
            disabled={readOnly || dirty || locked}
            onChange={onTogglePk}
            slotProps={{ input: { "aria-label": t("dataModels.inPrimaryKey", { name: a.name }) } }}
          />
        </TableCell>
        <TableCell>
          <CommitField
            onDirtyChange={(d) => onDirty(a.id, d)}
            value={a.name}
            label={t(physical ? "dataModels.physicalUi.columnName" : "dataModels.attributeName")}
            showFullValue
            disabled={readOnly || locked}
            onCommit={(name) => update({ name })}
          />
          <Stack direction="row" spacing={0.75} alignItems="center" sx={{ minWidth: 0 }}>
            {physical && (
              <Typography
                variant="caption"
                dir={native ? "ltr" : undefined}
                noWrap
                title={native ?? undefined}
                sx={{ fontFamily: native ? "monospace" : undefined, color: native ? "text.primary" : "text.secondary", minWidth: 0 }}
              >
                {native ?? t("dataModels.physicalUi.nativeMissing")}
              </Typography>
            )}
            {marks.map((mark) => (
              <Typography key={mark} variant="caption" sx={{ fontWeight: 700, color: "text.secondary" }}>
                <abbr title={t(`dataModels.badge.${mark}`)} style={{ textDecoration: "none" }}>{mark}</abbr>
              </Typography>
            ))}
            {match && (
              <Tooltip title={t(`dataModels.attributeInventory.${match}`)}>
                <Box
                  component="span"
                  role="img"
                  aria-label={t(`dataModels.attributeInventory.${match}`)}
                  sx={{ display: "flex", color: match === "same" ? "primary.main" : "text.secondary" }}
                >
                  <MaterialSymbol icon={match === "same" ? "link" : "draft"} size={14} />
                </Box>
              </Tooltip>
            )}
          </Stack>
        </TableCell>
        <TableCell>
          <TextField
            select
            fullWidth
            variant="standard"
            size="small"
            value={a.logical_type}
            disabled={readOnly || dirty}
            slotProps={{ htmlInput: { "aria-label": typeLabel } }}
            onChange={(e) => update({ logical_type: e.target.value })}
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
            sx={{ p: 0.5 }}
            // Not reported by the source: neither ticked nor clear. A click decides it.
            checked={a.nullable_known !== false && a.nullable}
            indeterminate={a.nullable_known === false}
            title={a.nullable_known === false ? t("dataModels.physical.nullUnknown") : undefined}
            disabled={readOnly || dirty || nullableLocked}
            onChange={(e) => update({ nullable: e.target.checked })}
            slotProps={{ input: { "aria-label": t("dataModels.nullableOf", { name: a.name }) } }}
          />
        </TableCell>
        <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
          <Tooltip title={t("dataModels.attributeDetails", { name: a.name })}>
            <IconButton size="small" sx={{ p: 0.5 }} aria-expanded={open} aria-label={t("dataModels.attributeDetails", { name: a.name })} onClick={toggle}>
              <MaterialSymbol icon={open ? "expand_less" : "expand_more"} size={18} />
            </IconButton>
          </Tooltip>
          <IconButton
            size="small"
            sx={{ p: 0.5 }}
            disabled={readOnly || dirty || locked}
            aria-label={t(physical ? "dataModels.physicalUi.columnActions" : "dataModels.attributeActions", { name: a.name })}
            aria-haspopup="menu"
            onClick={(e) => onMenu(e.currentTarget)}
          >
            <MaterialSymbol icon="more_vert" size={16} />
          </IconButton>
        </TableCell>
      </TableRow>
      {opened && (
        <TableRow style={{ display: open && !hidden ? undefined : "none" }}>
          <TableCell colSpan={5} sx={{ bgcolor: "action.hover" }}>
            <Stack spacing={1.5} sx={{ py: 1 }}>
              {physical && (
                <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap", rowGap: 1.5 }}>
                  <Box sx={{ flex: "1 1 160px" }}>
                    <CommitField
                      outlined
                      optional
                      code
                      label={t("dataModels.physicalUi.nativeType")}
                      value={native ?? ""}
                      disabled={readOnly || locked}
                      onDirtyChange={(d) => onDirty(`${a.id}.native`, d)}
                      onCommit={(v) => update({ native_type: v || null })}
                    />
                  </Box>
                  {NUMBERS.map((property) => {
                    const value = a.physical?.[property];
                    return (
                      <Box key={property} sx={{ flex: "1 1 76px", maxWidth: 110 }}>
                        <CommitField
                          outlined
                          optional
                          numeric
                          label={t(`dataModels.physicalUi.${property}`)}
                          value={typeof value === "number" || typeof value === "string" ? String(value) : ""}
                          disabled={readOnly || locked}
                          onDirtyChange={(d) => onDirty(`${a.id}.${property}`, d)}
                          onCommit={(v) => update({ [property]: v ? Number(v) : null })}
                        />
                      </Box>
                    );
                  })}
                </Stack>
              )}
              <CommitField
                outlined
                optional
                multiline
                label={t("common:labels.description")}
                value={a.definition ?? ""}
                disabled={readOnly}
                onDirtyChange={(d) => onDirty(`${a.id}.definition`, d)}
                onCommit={(v) => update({ definition: v || null })}
              />
            </Stack>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}
