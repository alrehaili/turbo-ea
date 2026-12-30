/** Every application with its TIME proposal (FC05-07) beside the recorded decision, and the way into an assessment. */
import { useMemo, useState } from "react";
import { Link as RouterLink } from "react-router";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Link from "@mui/material/Link";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { assessmentCoverage, CardLinks, GovorgReport, Metrics, names, ReportTable, sheet, StatusChip, type Column } from "@/features/govorg-reports/parts";
import type { TimeProposal, TimeRationalization, TimeRow } from "@/features/govorg-reports/types";
import AddApplicationDialog from "./AddApplicationDialog";
import { assessmentPath } from "./types";
import { useAmount } from "./useRationalizationText";

/** As the quadrant is drawn: high business fit on top, high technical fit last. */
const QUADRANT: TimeProposal[] = ["migrate", "invest", "eliminate", "tolerate"];
const SHOWN = 12;

export default function PortfolioTab({ canManage }: { canManage: boolean }) {
  const { t } = useTranslation(["reports", "common"]);
  const amount = useAmount();
  const [adding, setAdding] = useState<TimeRow | null>(null);
  const [version, setVersion] = useState(0);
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
    const decision = (r: TimeRow) => (r.decision ? t(`rationalization.decision.${r.decision}`) : t("govorg.time.notDecided"));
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
        label: t("rationalization.inAssessment"),
        text: (r) => r.assessments.map((a) => a.name).join(", "),
        cell: (r) => (
          <>
            {r.assessments.map((a) => (
              <Link key={a.id} component={RouterLink} to={assessmentPath(a.id)} dir="auto" sx={{ display: "block" }}>
                {a.name}
              </Link>
            ))}
            {canManage && (
              <Button size="small" sx={{ whiteSpace: "nowrap" }} onClick={() => setAdding(r)}>
                {t("rationalization.addToAssessment")}
              </Button>
            )}
            {!canManage && r.assessments.length === 0 && "—"}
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
      { label: t("govorg.time.users"), text: (r) => r.number_of_users ?? t("govorg.notRecorded") },
      {
        label: t("govorg.time.cost"),
        // Unavailable is said, never shown as 0.
        text: (r) => {
          if (r.cost_visible && r.annual_cost === null) return t("govorg.notRecorded");
          const basis = r.cost_basis ? ` (${t(`rationalization.costBasis.${r.cost_basis}`)})` : "";
          return amount(r.annual_cost, r.cost_visible) + basis;
        },
      },
    ];
  }, [t, amount, canManage]);

  const threshold = (label: string, value: number, options: number[], set: (n: number) => void) => (
    <TextField select size="small" label={label} value={value} onChange={(e) => set(Number(e.target.value))} sx={{ minWidth: 150 }}>
      {options.map((n) => (
        <MenuItem key={n} value={n}>
          {n}
        </MenuItem>
      ))}
    </TextField>
  );

  const exportXlsx = async (d: TimeRationalization) => {
    const { exportReportToXlsx } = await import("@/features/reports/reportExport");
    const title = t("rationalization.title");
    await exportReportToXlsx({ title, sheets: [sheet(t("rationalization.tab.portfolio"), columns, d.applications)] });
  };

  return (
    <>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, mb: 2 }}>
        {threshold(t("govorg.time.lowUpTo"), low, [1, 2, 3, 4].filter((n) => n < high), setLow)}
        {threshold(t("govorg.time.highFrom"), high, [2, 3, 4, 5].filter((n) => n > low), setHigh)}
      </Box>
      <GovorgReport<TimeRationalization>
        embedded
        title={t("rationalization.title")}
        icon="recycling"
        help={t("govorg.time.help")}
        path={`/rationalization/portfolio?low_max=${low}&high_min=${high}`}
        refetchKey={version}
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
                        <Chip key={a.id} size="small" variant="outlined" clickable component={RouterLink} to={`/cards/${a.id}`} label={<bdi>{a.name}</bdi>} />
                      ))}
                      {apps.length > SHOWN && <Chip size="small" label={`+${apps.length - SHOWN}`} />}
                    </Box>
                  </Paper>
                );
              })}
            </Box>
            <Box sx={{ display: "flex", justifyContent: "flex-end", mb: 1 }}>
              <Button size="small" startIcon={<MaterialSymbol icon="download" size={18} />} onClick={() => exportXlsx(d)}>
                {t("common:actions.export")}
              </Button>
            </Box>
            <ReportTable title={t("govorg.time.applications")} columns={columns} rows={d.applications} rowKey={(r) => r.id} empty={t("govorg.time.empty")} />
          </>
        )}
      </GovorgReport>
      <AddApplicationDialog
        open={adding !== null}
        application={adding ?? undefined}
        excludeIds={adding?.assessments.map((a) => a.id)}
        onClose={() => setAdding(null)}
        onAdded={() => {
          setAdding(null);
          setVersion((v) => v + 1);
        }}
      />
    </>
  );
}
