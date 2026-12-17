import { Fragment, useState, type ReactNode } from "react";
import { Box, Button, Chip, Collapse, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import type { DmAttribute, DmContent, DmRevisionDifference } from "@/types";
import { reportedNativeType } from "./nativeType";

export default function ColumnComparisonGrid({ before, after, changes, renderDetails, tableName }: {
  before: DmContent; after: DmContent; changes: DmRevisionDifference[]; tableName?: string;
  renderDetails: (change: DmRevisionDifference) => ReactNode;
}) {
  const { t } = useTranslation("diagrams");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const physical = after.kind === "physical";
  const recorded = t("dataModels.compare.notRecorded");
  const previous = new Map(before.attributes.map((a) => [a.id, a]));
  const current = new Map(after.attributes.map((a) => [a.id, a]));
  const keys = (content: DmContent, id: string) => {
    const badges: string[] = [];
    if (content.keys.some((k) => k.kind === "primary" && k.members.includes(id))) badges.push("PK");
    if (content.keys.some((k) => k.kind === "alternate" && k.members.includes(id))) badges.push("AK");
    if (content.relationships.some((r) => r.fk.some((p) => p.child_attribute_id === id))) badges.push("FK");
    return badges.join(" · ") || "—";
  };
  const nullable = (a: DmAttribute) => a.nullable_known === false ? recorded : t(a.nullable ? "dataModels.compare.yes" : "dataModels.compare.no");
  const value = (change: DmRevisionDifference, read: (a: DmAttribute, content: DmContent) => string) => {
    const a = previous.get(change.id), b = current.get(change.id);
    const old = a ? read(a, before) : undefined, next = b ? read(b, after) : undefined;
    return change.status === "changed" && old !== next ? <Stack spacing={0.25}>
      <Typography variant="caption" color="text.secondary">{t("dataModels.compare.before")}: {old}</Typography>
      <Typography variant="body2">{t("dataModels.compare.after")}: {next}</Typography>
    </Stack> : next ?? old ?? recorded;
  };
  const sorted = [...changes].sort((a, b) => (current.get(a.id) ?? previous.get(a.id))!.ordinal - (current.get(b.id) ?? previous.get(b.id))!.ordinal || a.name.localeCompare(b.name));
  return <Box sx={{ my: 1 }}>
    <Box role="region" tabIndex={0} aria-label={t("dataModels.compare.gridFor", { name: tableName ?? "" })} data-testid="comparison-grid-scroll" sx={{ overflow: "visible", border: 1, borderColor: "divider", borderRadius: 1 }}>
      <Box data-testid="comparison-grid-context" sx={{ position: "sticky", top: "var(--comparison-table-heading-height, 0px)", left: 0, zIndex: 4, bgcolor: "background.paper", height: 56, boxSizing: "border-box", px: 2, py: 0.5, borderBottom: 1, borderColor: "divider" }}>
        <Typography variant="subtitle2" noWrap title={tableName}>{tableName ? `${tableName} · ` : ""}{t(physical ? "dataModels.compare.columns" : "dataModels.compare.attributes")}</Typography>
        <Typography variant="caption" color="text.secondary" noWrap component="div">{t("dataModels.compare.keyLegend")}</Typography>
      </Box>
      <Table stickyHeader size="small" aria-label={t(physical ? "dataModels.compare.columnGrid" : "dataModels.compare.attributeGrid")} sx={{ minWidth: physical ? 820 : 680, "& td": { verticalAlign: "top", overflowWrap: "anywhere" } }}>
      <TableHead><TableRow>
        <TableCell sx={{ top: "calc(var(--comparison-table-heading-height, 0px) + 56px)", bgcolor: "background.paper", zIndex: 3 }}>{t("dataModels.compare.filter")}</TableCell><TableCell sx={{ top: "calc(var(--comparison-table-heading-height, 0px) + 56px)", bgcolor: "background.paper", zIndex: 3 }}>{t(physical ? "dataModels.compare.column" : "dataModels.compare.attribute")}</TableCell>
        {physical && <TableCell sx={{ top: "calc(var(--comparison-table-heading-height, 0px) + 56px)", bgcolor: "background.paper", zIndex: 3 }}>{t("dataModels.compare.fields.native_type")}</TableCell>}
        <TableCell sx={{ top: "calc(var(--comparison-table-heading-height, 0px) + 56px)", bgcolor: "background.paper", zIndex: 3 }}>{t(physical ? "dataModels.compare.logicalMapping" : "dataModels.compare.fields.logical_type")}</TableCell>
        <TableCell sx={{ top: "calc(var(--comparison-table-heading-height, 0px) + 56px)", bgcolor: "background.paper", zIndex: 3 }}>{t("dataModels.compare.fields.nullable")}</TableCell><TableCell sx={{ top: "calc(var(--comparison-table-heading-height, 0px) + 56px)", bgcolor: "background.paper", zIndex: 3 }}>{t("dataModels.compare.keyMembership")}</TableCell><TableCell sx={{ top: "calc(var(--comparison-table-heading-height, 0px) + 56px)", bgcolor: "background.paper", zIndex: 3 }}>{t("dataModels.compare.details")}</TableCell>
      </TableRow></TableHead>
      <TableBody>{sorted.map((change) => <Fragment key={change.id}>
        <TableRow sx={{ bgcolor: change.status === "removed" ? "action.hover" : undefined }}>
          <TableCell><Chip size="small" color={change.status === "added" ? "success" : change.status === "removed" ? "error" : "warning"} label={t(`dataModels.compare.${change.status}`)} /></TableCell>
          <TableCell component="th" scope="row">{value(change, (a) => a.name)}</TableCell>
          {physical && <TableCell>{value(change, (a) => reportedNativeType(a) ?? recorded)}</TableCell>}
          <TableCell>{value(change, (a) => a.logical_type)}</TableCell>
          <TableCell>{value(change, nullable)}</TableCell>
          <TableCell>{value(change, (a, content) => keys(content, a.id))}</TableCell>
          <TableCell><Button size="small" aria-expanded={expanded.has(change.id)} aria-controls={`column-diff-${change.id}`} aria-label={t("dataModels.compare.detailsFor", { name: (current.get(change.id) ?? previous.get(change.id))?.name })} onClick={() => setExpanded((old) => { const next = new Set(old); if (next.has(change.id)) next.delete(change.id); else next.add(change.id); return next; })}>{t(expanded.has(change.id) ? "dataModels.compare.hideDetails" : "dataModels.compare.details")}</Button></TableCell>
        </TableRow>
        <TableRow><TableCell colSpan={physical ? 7 : 6} sx={{ p: 0, border: expanded.has(change.id) ? undefined : 0 }}><Collapse in={expanded.has(change.id)} unmountOnExit><Box id={`column-diff-${change.id}`} sx={{ p: 2 }}>{renderDetails(change)}</Box></Collapse></TableCell></TableRow>
      </Fragment>)}</TableBody>
    </Table></Box>
  </Box>;
}
