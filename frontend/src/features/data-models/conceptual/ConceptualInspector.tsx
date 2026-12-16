import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Box, Button, Link, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { Link as RouterLink } from "react-router";
import CardPicker, { type CardOption } from "@/components/CardPicker";
import LinkifiedText from "@/components/LinkifiedText";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useFieldLabel, useOptionLabel } from "@/hooks/useResolveLabel";
import { useApiQuery } from "@/hooks/useApiQuery";
import type { Card, DmContent, DmOp, DmRoles } from "@/types";

export type ConceptualSelection = { kind: "concept" | "context" | "group" | "relationship"; id: string } | null;

export default function ConceptualInspector({
  content,
  selected,
  roles,
  readOnly,
  onRun,
}: {
  content: DmContent;
  selected: NonNullable<ConceptualSelection>;
  roles?: DmRoles;
  readOnly: boolean;
  onRun: (ops: DmOp[]) => Promise<boolean>;
}) {
  const { t } = useTranslation("diagrams");
  const { types } = useMetamodel();
  const fieldLabel = useFieldLabel();
  const optionLabel = useOptionLabel();
  const entity = content.entities.find((e) => selected.kind === "concept" && e.id === selected.id);
  const group = content.groups?.find((g) => selected.kind === "group" && g.id === selected.id);
  const context = content.context_refs?.find((c) => selected.kind === "context" && c.id === selected.id);
  const trace = content.traces.find((tr) => tr.entity_id === entity?.id && tr.mapping_kind === "realizes_concept");
  const cardId = trace?.card?.id ?? context?.card?.id;
  const card = useApiQuery<Card>(cardId ? `/cards/${cardId}` : null, { keepPreviousData: false });
  const [name, setName] = useState(entity?.name ?? group?.name ?? "");
  const [definition, setDefinition] = useState(entity?.definition ?? group?.description ?? "");
  const [groupId, setGroupId] = useState(entity?.group_id ?? "");
  const [domain, setDomain] = useState<CardOption | null>(group?.domain_card ?? null);
  const [link, setLink] = useState<CardOption | null>(null);
  const [ordinal, setOrdinal] = useState(group?.ordinal ?? 0);
  const [role, setRole] = useState(context?.role ?? "context");
  const [busy, setBusy] = useState(false);
  const disabled = readOnly || busy;
  const save = async () => {
    const op: DmOp = entity
      ? {
          op: "entity.update",
          id: entity.id,
          name: name.trim(),
          definition: definition.trim() || null,
          group_id: groupId || null,
        }
      : group
        ? {
            op: "group.update",
            id: group.id,
            name: name.trim(),
            description: definition.trim() || null,
            ordinal,
            ...(domain?.id !== group.domain_card?.id ? { domain_card_id: domain?.id ?? null } : {}),
          }
        : { op: "context.update", id: selected.id, role };
    setBusy(true);
    try {
      await onRun([op]);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Stack spacing={1.5}>
      {(entity || group) && (
        <>
          <TextField
            label={t("dataModels.conceptual.name")}
            value={name}
            disabled={disabled}
            onChange={(e) => setName(e.target.value)}
          />
          <TextField
            multiline
            minRows={2}
            label={t("dataModels.conceptual.definition")}
            value={definition}
            disabled={disabled}
            onChange={(e) => setDefinition(e.target.value)}
          />
        </>
      )}
      {entity && (
        <TextField
          select
          label={t("dataModels.conceptual.group")}
          value={groupId}
          disabled={disabled}
          onChange={(e) => setGroupId(e.target.value)}
        >
          <MenuItem value="">{t("dataModels.conceptual.ungrouped")}</MenuItem>
          {content.groups?.map((g) => (
            <MenuItem key={g.id} value={g.id}>
              {g.name}
            </MenuItem>
          ))}
        </TextField>
      )}
      {group && (
        <TextField
          type="number"
          label={t("dataModels.conceptual.groupOrder")}
          value={ordinal}
          disabled={disabled}
          onChange={(e) => setOrdinal(Math.max(0, Number(e.target.value)))}
        />
      )}
      {group && !!roles?.domain_types.length && (
        <CardPicker
          value={domain}
          onChange={setDomain}
          types={roles.domain_types}
          label={t("dataModels.conceptual.domainAssociation")}
          disabled={disabled}
        />
      )}
      {context && (
        <TextField
          select
          label={t("dataModels.conceptual.role")}
          value={role}
          disabled={disabled}
          onChange={(e) => setRole(e.target.value as typeof role)}
        >
          <MenuItem value="context">{t("dataModels.conceptual.context")}</MenuItem>
          <MenuItem value="scope">{t("dataModels.conceptual.scope")}</MenuItem>
        </TextField>
      )}
      <Button disabled={disabled || (!!(entity || group) && !name.trim())} onClick={() => void save()}>
        {t("dataModels.apply")}
      </Button>
      {entity && !trace && !!roles?.concept_types.length && (
        <>
          <CardPicker
            value={link}
            onChange={setLink}
            types={roles.concept_types}
            label={t("dataModels.conceptual.inventoryCard")}
            disabled={disabled}
          />
          <Button
            disabled={disabled || !link}
            onClick={() =>
              link &&
              void onRun([
                { op: "trace.create", entity_id: entity.id, card_id: link.id, mapping_kind: "realizes_concept" },
              ])
            }
          >
            {t("dataModels.linkToCard")}
          </Button>
        </>
      )}
      {cardId && (
        <Link component={RouterLink} to={`/cards/${cardId}`}>
          {t("dataModels.conceptual.openCard")}
        </Link>
      )}
      {card.loading && <Typography>{t("dataModels.conceptual.loadingInventory")}</Typography>}
      {card.error && <Typography color="error">{t("dataModels.conceptual.inventoryUnavailable")}</Typography>}
      {card.data && (
        <Box>
          <Typography variant="overline">{t("dataModels.conceptual.inventoryMetadata")}</Typography>
          <Typography variant="body2">
            <LinkifiedText text={card.data.description ?? ""} />
          </Typography>
          {Object.entries(card.data.attributes ?? {}).map(([key, value]) => {
            const field = types
              .find((ct) => ct.key === card.data?.type)
              ?.fields_schema?.flatMap((section) => section.fields)
              .find((f) => f.key === key);
            const option = field?.options?.find((o) => o.key === value);
            const label = field ? fieldLabel(field) : key;
            const display = option
              ? optionLabel(option)
              : value === null || value === ""
                ? t("dataModels.conceptual.notRecorded")
                : typeof value === "string"
                  ? value
                  : JSON.stringify(value);
            return (
              <Box key={key} sx={{ mt: 1 }}>
                <Typography variant="caption" color="text.secondary">
                  {label}
                </Typography>
                <Typography variant="body2">
                  <LinkifiedText text={display} />
                </Typography>
              </Box>
            );
          })}
        </Box>
      )}
    </Stack>
  );
}
