import { useEffect, useImperativeHandle, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Link, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { Link as RouterLink } from "react-router";
import MaterialSymbol from "@/components/MaterialSymbol";
import CardPicker, { type CardOption } from "@/components/CardPicker";
import LinkifiedText from "@/components/LinkifiedText";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useFieldLabel, useOptionLabel } from "@/hooks/useResolveLabel";
import { useApiQuery } from "@/hooks/useApiQuery";
import type { Card, DmContent, DmOp, DmRoles } from "@/types";
import TraceabilityChain from "../TraceabilityChain";

export type ConceptualSelection = { kind: "concept" | "context" | "group" | "relationship"; id: string } | null;

export default function ConceptualInspector({
  content,
  selected,
  roles,
  readOnly,
  onRun,
  modelId,
  onDirtyChange,
  editorRef,
  onAddRelationship,
  onSelectRelationship,
  onRegister,
}: {
  content: DmContent;
  selected: NonNullable<ConceptualSelection>;
  roles?: DmRoles;
  readOnly: boolean;
  onRun: (ops: DmOp[]) => Promise<boolean>;
  modelId?: string;
  onAddRelationship?: () => void;
  onSelectRelationship?: (id: string) => void;
  /** Create an inventory card for a concept only this model has. */
  onRegister?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  editorRef?: React.RefObject<{ save: () => Promise<boolean>; discard: () => void } | null>;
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
  const [tracing, setTracing] = useState(false);
  const [name, setName] = useState(entity?.name ?? group?.name ?? "");
  const [definition, setDefinition] = useState(entity?.definition ?? group?.description ?? "");
  const [groupId, setGroupId] = useState(entity?.group_id ?? "");
  const [domain, setDomain] = useState<CardOption | null>(group?.domain_card ?? null);
  const [link, setLink] = useState<CardOption | null>(null);
  const [ordinal, setOrdinal] = useState(group?.ordinal ?? 0);
  const [role, setRole] = useState(context?.role ?? "context");
  const [busy, setBusy] = useState(false);
  const snapshot = JSON.stringify([name, definition, groupId, domain?.id ?? null, ordinal, role, link?.id ?? null]);
  const [baseline, setBaseline] = useState(snapshot);
  const dirty = snapshot !== baseline;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const reset = () => {
    setName(entity?.name ?? group?.name ?? "");
    setDefinition(entity?.definition ?? group?.description ?? "");
    setGroupId(entity?.group_id ?? "");
    setDomain(group?.domain_card ?? null);
    setOrdinal(group?.ordinal ?? 0);
    setRole(context?.role ?? "context");
    setLink(null);
    setBaseline(JSON.stringify([entity?.name ?? group?.name ?? "", entity?.definition ?? group?.description ?? "", entity?.group_id ?? "", group?.domain_card?.id ?? null, group?.ordinal ?? 0, context?.role ?? "context", null]));
  };
  // Refresh a clean editor after undo/redo, but retain an unapplied draft.
  useEffect(() => {
    if (!dirtyRef.current) reset();
    // Only server content changes should reset a clean form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entity, group, context]);
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  const disabled = readOnly || busy;
  const save = async () => {
    if (disabled || (!!(entity || group) && !name.trim())) return false;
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
      const ops = [op];
      if (entity && !trace && link) ops.push({ op: "trace.create", entity_id: entity.id, card_id: link.id, mapping_kind: "realizes_concept" });
      const saved = await onRun(ops);
      if (saved) {
        setLink(null);
        setBaseline(JSON.stringify([name, definition, groupId, domain?.id ?? null, ordinal, role, null]));
        onDirtyChange?.(false);
      }
      return saved;
    } finally {
      setBusy(false);
    }
  };
  useImperativeHandle(editorRef, () => ({ save, discard: reset }));
  const relationships = (content.concept_relationships ?? []).filter((r) => (entity && (r.source_entity_id === entity.id || r.target_entity_id === entity.id)) || (context && (r.source_context_id === context.id || r.target_context_id === context.id)));
  const endpointName = (entityId: string | null, contextId: string | null) => {
    if (entityId) return content.entities.find((e) => e.id === entityId)?.name ?? t("dataModels.conceptual.unavailableCard");
    const ctx = content.context_refs?.find((c) => c.id === contextId);
    return ctx?.card?.name ?? (ctx ? content.card_labels?.[ctx.card_id]?.name : null) ?? t("dataModels.conceptual.unavailableCard");
  };
  /** Attributes or keys an earlier version stored on a concept; the conceptual level has none of its own. */
  const hasLegacy = !!entity && (!!content.attributes?.some((a) => a.entity_id === entity.id) || !!content.keys?.some((k) => k.entity_id === entity.id));
  return (
    <Stack spacing={1.5}>
      {dirty && <Alert severity="warning" sx={{ py: 0 }}>{t("dataModels.editing.unsaved")}</Alert>}
      {(entity || group) && (
        <>
          <TextField
            label={t("dataModels.conceptual.name")}
            value={name}
            disabled={disabled}
            onChange={(e) => setName(e.target.value)}
            slotProps={{ htmlInput: { dir: "auto" } }}
          />
          <TextField
            multiline
            minRows={2}
            label={t("dataModels.conceptual.definition")}
            value={definition}
            disabled={disabled}
            onChange={(e) => setDefinition(e.target.value)}
            slotProps={{ htmlInput: { dir: "auto" } }}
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
          slotProps={{ select: { displayEmpty: true } }}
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
      {context && <Typography variant="subtitle2">{context.card?.name ?? t("dataModels.conceptual.context")}</Typography>}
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
      {entity && (
        <Stack spacing={1} sx={{ borderTop: 1, borderColor: "divider", pt: 1.5 }}>
          <Stack direction="row" spacing={0.75} alignItems="center">
            <MaterialSymbol icon={trace ? "link" : "draft"} size={18} />
            <Typography variant="body2">{t(trace ? "dataModels.register.linked" : "dataModels.register.modelOnly")}</Typography>
          </Stack>
          {!trace && !!roles?.concept_types.length && (
            <CardPicker value={link} onChange={setLink} types={roles.concept_types}
              label={t("dataModels.conceptual.inventoryCard")} disabled={disabled} />
          )}
          {!trace && onRegister && (
            <Button size="small" sx={{ alignSelf: "flex-start" }} disabled={disabled} startIcon={<span aria-hidden="true"><MaterialSymbol icon="playlist_add" size={18} /></span>} onClick={onRegister}>
              {t("dataModels.register.action")}
            </Button>
          )}
        </Stack>
      )}
      <Stack direction="row" spacing={1} sx={{ position: "sticky", bottom: 0, bgcolor: "background.paper", py: 1, zIndex: 1 }}>
        <Button variant="contained" disabled={disabled || !dirty || (!!(entity || group) && !name.trim())} onClick={() => void save()}>
          {t("dataModels.apply")}
        </Button>
        <Button disabled={disabled || !dirty} onClick={reset}>{t("dataModels.editing.discard")}</Button>
      </Stack>
      {(entity || context) && <Accordion disableGutters defaultExpanded>
        <AccordionSummary expandIcon={<MaterialSymbol icon="expand_more" size={18} />}><Typography variant="body2" sx={{ fontWeight: 600 }}>{t("dataModels.conceptualUx.businessRelationships", { count: relationships.length })}</Typography></AccordionSummary>
        <AccordionDetails><Stack spacing={1}>
          {!relationships.length && <Typography variant="body2">{t("dataModels.conceptual.noRelationships")}</Typography>}
          {relationships.map((r) => {
            const sentence = `${endpointName(r.source_entity_id, r.source_context_id)} ${r.directed ? "→" : "↔"} ${r.name} ${r.directed ? "→" : "↔"} ${endpointName(r.target_entity_id, r.target_context_id)}`;
            return onSelectRelationship ? <Button key={r.id} disabled={busy} onClick={() => onSelectRelationship(r.id)} sx={{ textTransform: "none", justifyContent: "flex-start", textAlign: "start" }}>{sentence}</Button> : <Typography key={r.id} variant="body2"><LinkifiedText text={sentence} /></Typography>;
          })}
          {onAddRelationship && <Button size="small" disabled={disabled || content.entities.length + (content.context_refs?.length ?? 0) < 2} onClick={onAddRelationship}>{t("dataModels.conceptual.addRelationship")}</Button>}
        </Stack></AccordionDetails>
      </Accordion>}
      {entity && modelId && <Accordion disableGutters expanded={tracing} onChange={(_, open) => setTracing(open)}>
        <AccordionSummary expandIcon={<MaterialSymbol icon="expand_more" size={18} />}><Typography variant="body2" sx={{ fontWeight: 600 }}>{t("dataModels.section.traceability")}</Typography></AccordionSummary>
        <AccordionDetails>
          {tracing && <TraceabilityChain modelId={modelId} revision={content.revision} kind={content.kind} entityId={entity.id} entityName={entity.name} cards={trace?.card ? [{ id: trace.card.id, name: trace.card.name }] : []} />}
        </AccordionDetails>
      </Accordion>}
      {hasLegacy && <Accordion disableGutters>
        <AccordionSummary expandIcon={<MaterialSymbol icon="expand_more" size={18} />}><Typography variant="body2" sx={{ fontWeight: 600 }}>{t("dataModels.conceptualUx.technicalReferences")}</Typography></AccordionSummary>
        <AccordionDetails>
      {entity && (
          <Box>
            <Typography variant="overline">{t("dataModels.setup.legacy")}</Typography>
            <Typography variant="body2">{t("dataModels.setup.legacyHelp")}</Typography>
            {content.attributes
              .filter((a) => a.entity_id === entity.id)
              .map((a) => (
                <Typography key={a.id} variant="body2">
                  <LinkifiedText text={a.name} />
                </Typography>
              ))}
            {content.keys
              .filter((k) => k.entity_id === entity.id)
              .map((k) => (
                <Typography key={k.id} variant="body2">
                  <LinkifiedText text={k.name} />
                </Typography>
              ))}
          </Box>
        )}
        </AccordionDetails>
      </Accordion>}
      {cardId && (
        <Link component={RouterLink} to={`/cards/${cardId}`}>
          {t("dataModels.conceptual.openCard")}
        </Link>
      )}
      {card.loading && <Typography>{t("dataModels.conceptual.loadingInventory")}</Typography>}
      {card.error && <Typography color="error">{t("dataModels.conceptual.inventoryUnavailable")}</Typography>}
      {card.data && (
        <Accordion disableGutters>
          <AccordionSummary expandIcon={<MaterialSymbol icon="expand_more" size={18} />}><Typography variant="body2" sx={{ fontWeight: 600 }}>{t("dataModels.conceptual.inventoryMetadata")}</Typography></AccordionSummary>
          <AccordionDetails>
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
          </AccordionDetails>
        </Accordion>
      )}
    </Stack>
  );
}
