import { useState, type ReactNode } from "react";
import { Accordion, AccordionDetails, AccordionSummary, Button, Stack, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import type { DmRevisionDifference, DmView } from "@/types";
import { layoutSummary } from "./layoutSummary";

export default function LayoutChangeSummary({ change, before, after, names, details }: {
  change: DmRevisionDifference; before?: DmView; after?: DmView; names: Map<string, string>; details: ReactNode;
}) {
  const { t } = useTranslation("diagrams");
  const [limit, setLimit] = useState(20);
  const changes = layoutSummary(before, after);
  const view = after?.name ?? before?.name ?? change.name;
  return <Accordion defaultExpanded disableGutters slotProps={{ transition: { unmountOnExit: true } }}>
    <AccordionSummary expandIcon={<span aria-hidden="true">⌄</span>}><Typography variant="subtitle2">{view} · {t(`dataModels.compare.${change.status}`)}</Typography></AccordionSummary>
    <AccordionDetails>
      <Stack component="ul" spacing={1} sx={{ mt: 0, pl: 2.5 }}>
        {changes.slice(0, limit).map((item, i) => <Typography component="li" variant="body2" key={`${item.kind}:${item.entityId ?? i}`}>{t(`dataModels.compare.layoutSummary.${item.kind}`, { name: item.entityId ? names.get(item.entityId) ?? item.entityId : "", view, before: before?.name, after: after?.name })}</Typography>)}
        {!changes.length && <Typography component="li" variant="body2">{t("dataModels.compare.layoutSummary.other")}</Typography>}
      </Stack>
      {changes.length > limit && <Button onClick={() => setLimit((n) => n + 20)}>{t("dataModels.compare.more", { count: changes.length - limit })}</Button>}
      <Accordion disableGutters elevation={0} slotProps={{ transition: { unmountOnExit: true } }}>
        <AccordionSummary expandIcon={<span aria-hidden="true">⌄</span>}><Typography variant="body2">{t("dataModels.compare.technicalDetails")}</Typography></AccordionSummary>
        <AccordionDetails>{details}</AccordionDetails>
      </Accordion>
    </AccordionDetails>
  </Accordion>;
}
