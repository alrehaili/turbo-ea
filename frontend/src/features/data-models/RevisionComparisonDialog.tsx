import { useMemo, useState } from "react";
import { Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Chip, Collapse, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, LinearProgress, MenuItem, Stack, Tab, Tabs, TextField, Tooltip, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { useApiQuery } from "@/hooks/useApiQuery";
import type { DmContent, DmModelDetail, DmPublishedRevision, DmRevisionDifference } from "@/types";
import MaterialSymbol from "@/components/MaterialSymbol";
import { layoutSummary } from "./layoutSummary";
import LayoutChangeSummary from "./LayoutChangeSummary";
import RevisionChangeDetails from "./RevisionChangeDetails";
import ColumnComparisonGrid from "./ColumnComparisonGrid";
import { groupRevisionChanges, revisionDiff } from "./revisionDiff";

export default function RevisionComparisonDialog({ modelId, revisions, draftKey, unsaved, onClose }: {
  modelId: string; revisions: DmModelDetail["revisions"]; draftKey: string; unsaved: boolean; onClose: () => void;
}) {
  const { t } = useTranslation("diagrams");
  const [base, setBase] = useState(String(Math.max(...revisions.map((r) => r.number))));
  const [target, setTarget] = useState("draft");
  const [tab, setTab] = useState("model");
  const [filter, setFilter] = useState("all");
  const [limit, setLimit] = useState(50);
  const [search, setSearch] = useState("");
  const [showOptions, setShowOptions] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const options = { keepPreviousData: false, refetchKey: `${draftKey}:${refresh}` };
  const left = useApiQuery<DmPublishedRevision>(`/data-models/${modelId}/revisions/${base}`, { keepPreviousData: false });
  const right = useApiQuery<DmPublishedRevision>(target === "draft" ? null : `/data-models/${modelId}/revisions/${target}`, { keepPreviousData: false });
  // Do not use the workspace's view-scoped content: unplaced objects must not look deleted.
  const draft = useApiQuery<DmContent>(target === "draft" ? `/data-models/${modelId}/content` : null, options);
  const detail = useApiQuery<DmModelDetail>(target === "draft" ? `/data-models/${modelId}` : null, options);
  const after = target === "draft" ? draft.data : right.data?.semantic;
  const views = target === "draft" ? detail.data?.views : right.data?.views;
  const loading = left.loading || right.loading || draft.loading || detail.loading;
  const error = left.error ?? right.error ?? draft.error ?? detail.error;
  const inconsistent = target === "draft" && draft.data && detail.data && draft.data.revision !== detail.data.revision;
  const ready = !loading && !error && !inconsistent && !!left.data && !!after && !!views;
  const differences = useMemo(() => left.data && after && views ? revisionDiff(left.data.semantic, after, left.data.views, views) : [], [left.data, after, views]);
  const section = differences.filter((d) => tab === "layout" ? d.collection === "views" : d.collection !== "views");
  const groups = useMemo(() => left.data && after ? groupRevisionChanges(differences, left.data.semantic, after) : [], [differences, left.data, after]);
  const label = (value: string) => value === "draft" ? t("dataModels.compare.draft") : t("dataModels.release.published", { n: value });
  const names = new Map<string, string>();
  for (const content of [left.data?.semantic, after]) {
    for (const [id, card] of Object.entries(content?.card_labels ?? {})) names.set(id, card.name);
    for (const row of [...(content?.entities ?? []), ...(content?.groups ?? []), ...(content?.relationships ?? []), ...(content?.concept_relationships ?? [])]) names.set(row.id, row.name);
    for (const row of [...(content?.attributes ?? []), ...(content?.keys ?? [])]) names.set(row.id, `${names.get(row.entity_id) ?? row.entity_id} / ${row.name}`);
    for (const row of content?.context_refs ?? []) names.set(row.id, content?.card_labels?.[row.card_id]?.name ?? row.card?.name ?? row.id);
  }
  const matches = (d: DmRevisionDifference) => (filter === "all" || d.status === filter) && `${d.name} ${d.collection === "views" ? layoutSummary(left.data?.views.find((v) => v.id === d.id), views?.find((v) => v.id === d.id)).map((item) => item.entityId ? names.get(item.entityId) ?? item.entityId : "").join(" ") : ""} ${d.fields.map((f) => `${f.path} ${f.path.replace(/_/g, " ")}`).join(" ")}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase());
  const visible = section.filter(matches);
  const filteredGroups = groups.map((g) => ({ ...g, changes: g.changes.filter(matches) })).filter((g) => g.changes.length);
  const physical = after?.kind === "physical";
  const physicalFields: Record<string, string> = {
    entity_id: "table", logical_type: "logicalMapping", parent_entity_id: "referencedTable", child_entity_id: "referencingTable",
    source_entity_id: "sourceTable", target_entity_id: "targetTable", parent_attribute_id: "referencedColumn", child_attribute_id: "referencingColumn",
  };
  const propertyLabel = (part: string) => t(physical && physicalFields[part] ? `dataModels.compare.${physicalFields[part]}` : `dataModels.compare.fields.${part}`, { defaultValue: part.replace(/_/g, " ") });
  const format = (value: unknown): string => {
    if (value === undefined) return t("dataModels.compare.absent");
    if (value === null) return t("dataModels.compare.empty");
    if (typeof value === "boolean") return t(value ? "dataModels.compare.yes" : "dataModels.compare.no");
    if (typeof value === "string") return names.get(value) ?? (value || t("dataModels.compare.empty"));
    if (Array.isArray(value)) return value.map(format).join(", ") || t("dataModels.compare.empty");
    if (typeof value === "object") return Object.entries(value).map(([k, v]) => `${propertyLabel(k)}: ${format(v)}`).join("; ");
    return String(value);
  };
  const collectionLabel = (collection: string) => t(physical && collection === "entities" ? "dataModels.compare.tables" : physical && collection === "attributes" ? "dataModels.compare.columns" : !physical && collection === "entities" ? "dataModels.compare.entities" : !physical && collection === "attributes" ? "dataModels.compare.attributes" : `dataModels.compare.collections.${collection}`);
  const fieldLabel = (path: string) => path.split(".").map((part) => names.get(part) ?? propertyLabel(part)).join(" / ");
  const renderDetails = (d: DmRevisionDifference, column = false) => <RevisionChangeDetails change={d} column={column} fieldLabel={fieldLabel} format={format} />;
  const renderChange = (d: DmRevisionDifference, expanded = false) => <Accordion key={`${d.collection}:${d.id}`} defaultExpanded={expanded} disableGutters slotProps={{ transition: { unmountOnExit: true } }}>
    <AccordionSummary expandIcon={<span>⌄</span>}><Stack spacing={0.5}><Typography variant="subtitle2">{d.name}</Typography><Typography variant="caption">{t(`dataModels.compare.${d.status}`)} · {collectionLabel(d.collection)} · {d.fields.length} {t("dataModels.compare.properties")}</Typography></Stack></AccordionSummary>
    <AccordionDetails>{renderDetails(d)}</AccordionDetails>
  </Accordion>;
  const shown = tab === "model" ? filteredGroups.length : visible.length;
  const shownChanges = tab === "model" ? filteredGroups.slice(0, limit).reduce((total, g) => total + g.changes.length, 0) : Math.min(visible.length, limit);
  const filtersActive = search !== "" || filter !== "all";
  const clearFilters = () => { setSearch(""); setFilter("all"); setLimit(50); };
  return <Dialog open aria-labelledby="comparison-title" onClose={onClose} fullWidth maxWidth="lg" sx={{ "& .MuiDialog-paper": { height: "min(900px, calc(100dvh - 32px))", maxHeight: "calc(100dvh - 32px)", m: { xs: 1, sm: 2 }, width: { xs: "calc(100% - 16px)", sm: "calc(100% - 32px)" }, overflow: "hidden" } }}>
    <DialogTitle sx={{ py: 1 }}><Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
      <Typography id="comparison-title" component="span" variant="h6" sx={{ flex: 1 }}>{t("dataModels.compare.title")}</Typography>
      <Button size="small" aria-expanded={showOptions} aria-controls="comparison-revisions" onClick={() => setShowOptions((v) => !v)}>{t(showOptions ? "dataModels.compare.hideRevisions" : "dataModels.compare.changeRevisions")}</Button>
      <Tooltip title={t("dataModels.compare.about")}><IconButton size="small" aria-label={t("dataModels.compare.about")} aria-expanded={showHelp} aria-controls="comparison-help" onClick={() => setShowHelp((v) => !v)}><MaterialSymbol icon="help" size={20} /></IconButton></Tooltip>
    </Stack></DialogTitle>
    <Box data-testid="comparison-header" sx={{ px: { xs: 2, sm: 3 }, pb: 1, flexShrink: 0, borderBottom: 1, borderColor: "divider", bgcolor: "background.paper" }}>
<Collapse in={showHelp} unmountOnExit><Typography id="comparison-help" variant="caption" color="text.secondary">{t("dataModels.compare.scope")}</Typography></Collapse>
      {unsaved && target === "draft" && <Alert severity="warning" sx={{ mt: 1 }}>{t("dataModels.compare.unsaved")}</Alert>}
      <Collapse in={showOptions} unmountOnExit><Stack id="comparison-revisions" direction="row" spacing={1} sx={{ py: 1 }}>
        <TextField select fullWidth size="small" label={t("dataModels.compare.from")} value={base} onChange={(e) => { setBase(e.target.value); setLimit(50); }}>{revisions.map((r) => <MenuItem key={r.number} value={String(r.number)}>{label(String(r.number))}</MenuItem>)}</TextField>
        <TextField select fullWidth size="small" label={t("dataModels.compare.to")} value={target} onChange={(e) => { setTarget(e.target.value); setLimit(50); }}><MenuItem value="draft">{label("draft")}</MenuItem>{revisions.map((r) => <MenuItem key={r.number} value={String(r.number)}>{label(String(r.number))}</MenuItem>)}</TextField>
      </Stack></Collapse>
      {loading && <LinearProgress aria-label={t("dataModels.compare.loading")} />}
      {error && <Alert severity="error">{error.message}</Alert>}
      {inconsistent && <Alert severity="warning">{t("dataModels.compare.moved")}</Alert>}
      {ready && <>
        <Typography variant="caption">{label(base)} → {label(target)}{target === "draft" ? ` · ${t("dataModels.release.draft", { n: draft.data?.revision })}` : ""}</Typography>
        <Tabs value={tab} onChange={(_, value) => { setTab(value); setLimit(50); }} aria-label={t("dataModels.compare.sections")} variant="fullWidth">
          <Tab value="model" id="comparison-model-tab" aria-controls="comparison-results" label={t("dataModels.compare.modelTab", { count: differences.filter((d) => d.collection !== "views").length })} />
          <Tab value="layout" id="comparison-layout-tab" aria-controls="comparison-results" label={t("dataModels.compare.layoutTab", { count: differences.filter((d) => d.collection === "views").length })} />
        </Tabs>
        <Stack direction="row" flexWrap="wrap" gap={1} sx={{ my: 0.5 }}>{(["added", "removed", "changed"] as const).map((status) => <Chip size="small" key={status} color={status === "added" ? "success" : status === "removed" ? "error" : "warning"} label={`${t(`dataModels.compare.${status}`)}: ${section.filter((d) => d.status === status).length}`} />)}</Stack>
        <Stack direction="row" spacing={1}>
          <TextField size="small" fullWidth label={t("dataModels.compare.search")} value={search} onChange={(e) => { setSearch(e.target.value); setLimit(50); }} />
          <TextField select size="small" sx={{ minWidth: 160, flexShrink: 0 }} label={t("dataModels.compare.filter")} value={filter} onChange={(e) => { setFilter(e.target.value); setLimit(50); }}>{["all", "added", "removed", "changed"].map((s) => <MenuItem key={s} value={s}>{t(`dataModels.compare.${s}`)}</MenuItem>)}</TextField>
        </Stack>
        <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1} sx={{ mt: 0.5 }}>
          <Typography variant="caption" role="status" aria-live="polite" aria-atomic="true">{t("dataModels.compare.showing", { shown: shownChanges, total: section.length })}</Typography>
          <Button size="small" disabled={!filtersActive} onClick={clearFilters}>{t("dataModels.compare.clearFilters")}</Button>
        </Stack>
      </>}
    </Box>
    <DialogContent id="comparison-results" role="tabpanel" aria-labelledby={`comparison-${tab}-tab`} data-testid="comparison-results" tabIndex={0} sx={{ minHeight: 0, overflow: "auto", flex: 1, pt: 0 }}>
      {ready && <>
        {!differences.length && <Alert severity="success">{t("dataModels.compare.identical")}</Alert>}
        {!!differences.length && !section.length && <Alert severity="success">{t(tab === "model" ? "dataModels.compare.noModel" : "dataModels.compare.noLayout")}</Alert>}
        {!!section.length && !visible.length && <Alert severity="info">{t("dataModels.compare.noMatches")}</Alert>}
        {tab === "layout" ? visible.slice(0, limit).map((d) => <LayoutChangeSummary key={`${base}:${target}:${d.id}:${draftKey}:${refresh}`} change={d} before={left.data?.views.find((v) => v.id === d.id)} after={views?.find((v) => v.id === d.id)} names={names} details={renderDetails(d)} />) : filteredGroups.slice(0, limit).map((g) => <Accordion key={g.id} disableGutters sx={{ "--comparison-table-heading-height": "96px", "& > .MuiAccordion-heading": { display: "block", height: 96, boxSizing: "border-box", position: "sticky", top: 0, zIndex: 5, bgcolor: "background.paper", borderBottom: 1, borderColor: "divider", "& .MuiAccordionSummary-root": { height: 95, minHeight: 95, bgcolor: "background.paper", "& .MuiAccordionSummary-content": { minWidth: 0 } } } }} slotProps={{ transition: { unmountOnExit: true, timeout: 0 } }}>
          <AccordionSummary expandIcon={<span aria-hidden="true">⌄</span>}><Stack spacing={0.5} sx={{ minWidth: 0, width: "100%" }}>
            <Typography variant="subtitle1" noWrap title={g.name}>{g.name || t("dataModels.compare.shared")}</Typography>
            <Typography variant="caption" noWrap>{g.id !== "shared" && `${t(`dataModels.compare.${g.status}`)} · `}{t("dataModels.compare.objectCount", { count: g.changes.length })}</Typography>
            <Typography variant="caption" color="text.secondary" noWrap>{[...new Set(g.changes.map((d) => d.collection))].map((collection) => `${collectionLabel(collection)}: ${g.changes.filter((d) => d.collection === collection).length}`).join(" · ")}</Typography>
          </Stack></AccordionSummary>
          <AccordionDetails sx={{ px: { xs: 1, sm: 2 } }}>
            {g.changes.some((d) => d.collection === "attributes") && left.data && after && <ColumnComparisonGrid key={`${base}:${target}:${g.id}:${draftKey}:${refresh}`} before={left.data.semantic} after={after} tableName={g.name || t("dataModels.compare.shared")} changes={g.changes.filter((d) => d.collection === "attributes")} renderDetails={(d) => renderDetails(d, true)} />}
            {g.changes.filter((d) => d.collection !== "attributes").map((d) => renderChange(d, g.changes.length === 1))}
          </AccordionDetails>
        </Accordion>)}
        {shown > limit && <Button onClick={() => setLimit((n) => n + 50)}>{t("dataModels.compare.more", { count: shown - limit })}</Button>}
      </>}
    </DialogContent>
    <DialogActions><Button disabled={loading} onClick={() => { setRefresh((n) => n + 1); left.refetch(); right.refetch(); }}>{t("dataModels.compare.refresh")}</Button><Button onClick={onClose}>{t("dataModels.close")}</Button></DialogActions>
  </Dialog>;
}
