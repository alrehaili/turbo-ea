import { Accordion, AccordionDetails, AccordionSummary, Box, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import type { DmRevisionDifference } from "@/types";

// The compact column row already presents these properties, including before/after values.
const rowProperties = new Set(["name", "native_type", "logical_type", "nullable"]);

export default function RevisionChangeDetails({ change, column = false, fieldLabel, format }: {
  change: DmRevisionDifference; column?: boolean;
  fieldLabel: (path: string) => string; format: (value: unknown) => string;
}) {
  const { t } = useTranslation("diagrams");
  const additional = column ? change.fields.filter((f) => !rowProperties.has(f.path)) : change.fields;
  const repeated = column ? change.fields.filter((f) => rowProperties.has(f.path)) : [];
  const table = (fields: DmRevisionDifference["fields"]) => <Box sx={{ overflowX: "auto" }}>
    <Table size="small" sx={{ minWidth: change.status === "changed" ? 520 : 320, tableLayout: "fixed", "& td": { verticalAlign: "top", overflowWrap: "anywhere", whiteSpace: "pre-wrap" } }}>
      <TableHead><TableRow><TableCell>{t("dataModels.compare.property")}</TableCell>
        {change.status === "changed" ? <><TableCell>{t("dataModels.compare.before")}</TableCell><TableCell>{t("dataModels.compare.after")}</TableCell></> : <TableCell>{t(change.status === "added" ? "dataModels.compare.addedDetails" : "dataModels.compare.removedDetails")}</TableCell>}
      </TableRow></TableHead>
      <TableBody>{fields.map((f) => <TableRow key={f.path}><TableCell>{fieldLabel(f.path)}</TableCell>
        {change.status === "changed" ? <><TableCell sx={{ bgcolor: "action.hover" }}>{format(f.before)}</TableCell><TableCell>{format(f.after)}</TableCell></> : <TableCell>{format(change.status === "added" ? f.after : f.before)}</TableCell>}
      </TableRow>)}</TableBody>
    </Table>
  </Box>;
  return <Box>
    {additional.length ? <>{column && <Typography variant="subtitle2" sx={{ mb: 1 }}>{t("dataModels.compare.additionalDetails")}</Typography>}{table(additional)}</> : <Typography variant="body2" color="text.secondary">{t("dataModels.compare.rowValuesOnly")}</Typography>}
    {!!repeated.length && <Accordion disableGutters elevation={0} sx={{ mt: 1, "&:before": { display: "none" } }} slotProps={{ transition: { unmountOnExit: true } }}>
      <AccordionSummary expandIcon={<span aria-hidden="true">⌄</span>}><Typography variant="body2">{t("dataModels.compare.rowValues", { count: repeated.length })}</Typography></AccordionSummary>
      <AccordionDetails>{table(repeated)}</AccordionDetails>
    </Accordion>}
  </Box>;
}
