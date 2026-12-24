import { useMemo, useState, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import IconButton from "@mui/material/IconButton";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { api } from "@/api/client";
import ClickableCardName from "@/components/ClickableCardName";
import LinkifiedText from "@/components/LinkifiedText";
import MaterialSymbol from "@/components/MaterialSymbol";
import { OptionChip } from "@/components/OptionChip";
import { useTrackOwnCardWrite } from "@/features/cards/ownCardWrite";
import { useMetamodel } from "@/hooks/useMetamodel";
import {
  useFieldLabel,
  useOptionLabel,
  useRelationLabel,
  useTypeLabel,
} from "@/hooks/useResolveLabel";
import type { FieldDef, Relation, RelationType } from "@/types";
import RelationAttrsPopover from "./RelationAttrsPopover";
import { hasEditableRelationAttributes } from "./RelationAttributesEditor";
import { RelationLifecyclePopover, RelationPhaseChip } from "./RelationLifecycleControls";

interface Row {
  rel: Relation;
  rt: RelationType;
}

/**
 * What a project changes, in one table: one row per link, one column per
 * attribute the change types share. The columns come from the relation types'
 * own schemas, so an attribute added there appears here.
 */
export default function ArchitectureChangesTable({
  groups,
  todayMs,
  canManageRelations,
  onUpdated,
  onLifecycleUpdated,
  onRemoved,
}: {
  /** Relation types seen from their source, each with its links. */
  groups: { rt: RelationType; rels: Relation[] }[];
  todayMs: number;
  canManageRelations: boolean;
  onUpdated: (updated: Relation) => void;
  onLifecycleUpdated: (updated: Relation) => void;
  onRemoved: (removed: Relation) => void;
}) {
  const { t, i18n } = useTranslation(["cards", "common"]);
  const { getType } = useMetamodel();
  const typeLabel = useTypeLabel();
  const relLabel = useRelationLabel();
  const fieldLabel = useFieldLabel();
  const optionLabel = useOptionLabel();
  const trackOwnWrite = useTrackOwnCardWrite();
  const [error, setError] = useState("");
  const [open, setOpen] = useState<
    (Row & { anchor: HTMLElement; what: "attributes" | "dates" }) | null
  >(null);

  const { rows, fields } = useMemo(() => {
    const byKey = new Map<string, FieldDef>();
    for (const { rt } of groups) {
      for (const f of rt.attributes_schema ?? []) if (!byKey.has(f.key)) byKey.set(f.key, f);
    }
    return {
      rows: groups
        .flatMap(({ rt, rels }): Row[] => rels.map((rel) => ({ rel, rt })))
        .sort((a, b) =>
          (a.rel.target?.name ?? "").localeCompare(b.rel.target?.name ?? "", i18n.language),
        ),
      fields: [...byKey.values()],
    };
  }, [groups, i18n.language]);
  // The verb is worth a column only when it tells rows apart.
  const verbs = new Set(groups.map(({ rt }) => relLabel(rt)));

  const remove = async (rel: Relation) => {
    setError("");
    try {
      await trackOwnWrite(() => api.delete(`/relations/${rel.id}`));
      onRemoved(rel);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common:errors.generic"));
    }
  };

  const cell = (rt: RelationType, rel: Relation, key: string) => {
    // This row's own definition of the field: its options may differ.
    const field = (rt.attributes_schema ?? []).find((f) => f.key === key);
    const value = (rel.attributes as Record<string, unknown> | undefined)?.[key];
    if (!field || value == null || value === "") {
      return (
        <Typography variant="body2" color="text.secondary">
          {t("common:labels.notSet")}
        </Typography>
      );
    }
    if (field.type === "single_select" || field.type === "multiple_select") {
      return [value].flat().map((v) => {
        const option = (field.options ?? []).find((o) => o.key === v);
        return (
          <OptionChip
            key={String(v)}
            dense
            option={option}
            value={String(v)}
            label={option ? optionLabel(option) : undefined}
          />
        );
      });
    }
    return <LinkifiedText text={String(value)} />;
  };

  return (
    <>
      {error && (
        <Alert severity="error" onClose={() => setError("")} sx={{ mb: 1 }}>
          {error}
        </Alert>
      )}
      <TableContainer sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1 }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>{t("relations.changes.element")}</TableCell>
              {verbs.size > 1 && <TableCell>{t("relations.relationType")}</TableCell>}
              {fields.map((f) => (
                <TableCell key={f.key}>{fieldLabel(f)}</TableCell>
              ))}
              {canManageRelations && <TableCell />}
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map(({ rel, rt }) => {
              const type = getType(rt.target_type_key);
              return (
                <TableRow key={rel.id} hover>
                  <TableCell>
                    <ClickableCardName
                      name={rel.target?.name || t("relations.unknown")}
                      to={`/cards/${rel.target_id}`}
                      dotColor={type?.color}
                    />
                    <Typography variant="caption" color="text.secondary" component="div">
                      {typeLabel(type) || rt.target_type_key}
                    </Typography>
                    <RelationPhaseChip lifecycle={rel.lifecycle} todayMs={todayMs} />
                  </TableCell>
                  {verbs.size > 1 && <TableCell>{relLabel(rt)}</TableCell>}
                  {fields.map((f) => (
                    <TableCell key={f.key} sx={{ overflowWrap: "anywhere" }}>
                      {cell(rt, rel, f.key)}
                    </TableCell>
                  ))}
                  {canManageRelations && (
                    <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                      {hasEditableRelationAttributes(rt) && (
                        <RowAction
                          icon="edit"
                          label={t("relations.editAttributes")}
                          onClick={(e) =>
                            setOpen({ rel, rt, anchor: e.currentTarget, what: "attributes" })
                          }
                        />
                      )}
                      {rt.lifecycle_enabled && (
                        <RowAction
                          icon="schedule"
                          label={t("relations.lifecycle.editDates")}
                          onClick={(e) =>
                            setOpen({ rel, rt, anchor: e.currentTarget, what: "dates" })
                          }
                        />
                      )}
                      <RowAction
                        icon="close"
                        label={t("common:actions.remove")}
                        onClick={() => void remove(rel)}
                      />
                    </TableCell>
                  )}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
      {open?.what === "attributes" && (
        <RelationAttrsPopover
          open
          anchorEl={open.anchor}
          onClose={() => setOpen(null)}
          rt={open.rt}
          relation={open.rel}
          onSaved={onUpdated}
        />
      )}
      {open?.what === "dates" && (
        <RelationLifecyclePopover
          open
          anchorEl={open.anchor}
          onClose={() => setOpen(null)}
          relation={open.rel}
          onSaved={onLifecycleUpdated}
        />
      )}
    </>
  );
}

function RowAction({
  icon,
  label,
  onClick,
}: {
  icon: string;
  label: string;
  onClick: (e: MouseEvent<HTMLButtonElement>) => void;
}) {
  return (
    <Tooltip title={label}>
      <IconButton size="small" aria-label={label} onClick={onClick}>
        <MaterialSymbol icon={icon} size={18} />
      </IconButton>
    </Tooltip>
  );
}
