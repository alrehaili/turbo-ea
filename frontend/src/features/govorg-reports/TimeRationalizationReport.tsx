/** TIME rationalization (FC05-07): proposals beside the recorded decisions. */
import { useMemo, useState } from "react";
import { Link as RouterLink } from "react-router";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import Link from "@mui/material/Link";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useAuthContext } from "@/hooks/AuthContext";
import { useCurrency } from "@/hooks/useCurrency";
import { hasPermission } from "@/components/RequirePermission";
import { assessmentCoverage, CardLinks, GovorgReport, Metrics, names, ReportTable, sheet, StatusChip, type Column } from "./parts";
import type { TimeProposal, TimeRationalization, TimeRow } from "./types";

/** As the quadrant is drawn: high business fit on top, high technical fit last. */
const QUADRANT: TimeProposal[] = ["migrate", "invest", "eliminate", "tolerate"];
const SHOWN = 12;

export default function TimeRationalizationReport() {
  const { t } = useTranslation("reports");
  const { user } = useAuthContext();
  const { fmt } = useCurrency();
  const [low, setLow] = useState(2);
  const [high, setHigh] = useState(4);
  const columns = useMemo<Column<TimeRow>[]>(() => {
    const impact = (r: TimeRow) => [
      { key: "services", cards: r.services },
      { key: "processes", cards: r.processes },
      { key: "capabilities", cards: r.capabilities },
      { key: "dependents", cards: r.dependent_applications },
      { key: "data", cards: r.authoritative_data },
    ];
    const decision = (r: TimeRow) => (r.decision ? t(`govorg.time.${r.decision}`) : t("govorg.time.notDecided"));
    return [
      { label: t("govorg.time.application"), text: (r) => r.name, cell: (r) => <CardLinks cards={[r]} /> },
      { label: t("govorg.time.businessFit"), text: (r) => r.business_fit ?? t("govorg.notAssessed") },
      { label: t("govorg.time.technicalFit"), text: (r) => r.technical_fit ?? t("govorg.notAssessed") },
      {
        label: t("govorg.time.proposal"),
        text: (r) => t(`govorg.time.proposed.${r.proposal}`),
        cell: (r) => <StatusChip label={t(`govorg.time.proposed.${r.proposal}`)} tone={r.proposal === "review" ? "default" : "info"} />,
      },
      {
        label: t("govorg.time.decision"),
        text: decision,
        cell: (r) => (
          <>
            {decision(r)}
            {r.decision && (
              <Typography variant="caption" color="text.secondary" component="div">
                {t(r.decision_approved ? "govorg.time.cardApproved" : "govorg.time.cardNotApproved")}
              </Typography>
            )}
          </>
        ),
      },
      {
        label: t("govorg.time.missing"),
        text: (r) => r.missing.map((m) => t(`govorg.time.need.${m}`)).join(", "),
        cell: (r) => (r.missing.length ? r.missing.map((m) => t(`govorg.time.need.${m}`)).join(", ") : "—"),
      },
      {
        label: t("govorg.time.impact"),
        text: (r) => impact(r).filter((i) => i.cards.length).map((i) => `${t(`govorg.time.on.${i.key}`)}: ${names(i.cards)}`).join("; "),
        cell: (r) => {
          const found = impact(r).filter((i) => i.cards.length);
          return found.length === 0
            ? t("govorg.noneRecorded")
            : found.map((i) => (
                <Box key={i.key}>
                  <Typography variant="caption" color="text.secondary">{t(`govorg.time.on.${i.key}`)}: </Typography>
                  <CardLinks cards={i.cards} />
                </Box>
              ));
        },
      },
      { label: t("govorg.time.alternatives"), text: (r) => names(r.alternatives), cell: (r) => <CardLinks cards={r.alternatives} empty={t("govorg.noneRecorded")} /> },
      {
        label: t("govorg.time.cost"),
        // Unavailable is said, never shown as 0.
        text: (r) => (!r.cost_visible ? t("govorg.time.costHidden") : r.annual_cost === null ? t("govorg.notRecorded") : fmt.format(r.annual_cost)),
      },
    ];
  }, [t, fmt]);

  const threshold = (label: string, value: number, options: number[], set: (n: number) => void) => (
    <TextField select size="small" label={label} value={value} onChange={(e) => set(Number(e.target.value))} sx={{ minWidth: 150 }}>
      {options.map((n) => (
        <MenuItem key={n} value={n}>
          {n}
        </MenuItem>
      ))}
    </TextField>
  );

  return (
    <GovorgReport<TimeRationalization>
      title={t("govorg.time.title")}
      icon="recycling"
      help={t("govorg.time.help")}
      path={`/reports/govorg/time?low_max=${low}&high_min=${high}`}
      toolbar={
        <>
          {threshold(t("govorg.time.lowUpTo"), low, [1, 2, 3, 4].filter((n) => n < high), setLow)}
          {threshold(t("govorg.time.highFrom"), high, [2, 3, 4, 5].filter((n) => n > low), setHigh)}
          {hasPermission(user?.permissions, "rationalization.view") && (
            <Link component={RouterLink} to="/rationalization" sx={{ alignSelf: "center" }}>
              {t("govorg.time.register")}
            </Link>
          )}
        </>
      }
      sheets={(d) => [sheet(t("govorg.time.title"), columns, d.applications)]}
    >
      {(d) => (
        <>
          <Metrics
            items={[
              { label: t("govorg.time.applications"), value: d.summary.applications },
              assessmentCoverage(
                t,
                d.applications.filter((a) => a.business_fit !== null && a.technical_fit !== null).length,
                d.summary.applications,
              ),
              { label: t("govorg.time.proposed.review"), value: d.summary.review, help: t("govorg.time.reviewHelp") },
              { label: t("govorg.time.decided"), value: d.summary.decided },
              { label: t("govorg.time.differs"), value: d.summary.differs, help: t("govorg.time.differsHelp") },
            ]}
          />
          <Typography variant="caption" color="text.secondary">{t("govorg.time.axes")}</Typography>
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, gap: 2, mb: 3, mt: 0.5 }}>
            {QUADRANT.map((key) => {
              const apps = d.applications.filter((a) => a.proposal === key);
              return (
                <Paper key={key} variant="outlined" sx={{ p: 2, minHeight: 110 }}>
                  <Typography sx={{ fontWeight: 600 }}>
                    {t(`govorg.time.proposed.${key}`)} · {apps.length}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 1 }}>
                    {t(`govorg.time.quadrant.${key}`)}
                  </Typography>
                  <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>
                    {apps.slice(0, SHOWN).map((a) => (
                      <Chip key={a.id} size="small" variant="outlined" clickable component={RouterLink} to={`/cards/${a.id}`} label={a.name} />
                    ))}
                    {apps.length > SHOWN && <Chip size="small" label={`+${apps.length - SHOWN}`} />}
                  </Box>
                </Paper>
              );
            })}
          </Box>
          <ReportTable title={t("govorg.time.applications")} columns={columns} rows={d.applications} rowKey={(r) => r.id} empty={t("govorg.time.empty")} />
        </>
      )}
    </GovorgReport>
  );
}
