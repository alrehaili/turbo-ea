/** Project architecture alignment and approval (FC05-01). */
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { organizationName } from "@/i18n";
import CardPicker, { type CardOption } from "@/components/CardPicker";
import { hasPermission } from "@/components/RequirePermission";
import type { ExportSheet } from "@/features/reports/reportExport";
import { useAuthContext } from "@/hooks/AuthContext";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useDateFormat } from "@/hooks/useDateFormat";
import { isRtlLocale } from "@/i18n";
import { todayIsoDate } from "@/lib/dates";
import { isGovorg, typeKey } from "@/lib/semantics";
import AlignmentAssessment, { ALIGNMENT_TONE } from "./AlignmentAssessment";
import { CardLinks, GovorgReport, Metrics, names, ReportTable, sheet, StatusChip, useErrorText, type Column } from "./parts";
import type { CardRef, ProjectAlignment, StoredAssessment, StoredItem } from "./types";
import { useFieldValue } from "./useFieldValue";

type Objective = ProjectAlignment["objectives"][number];
type Change = ProjectAlignment["changes"][number];
type Use = NonNullable<ProjectAlignment["standards"]>["uses"][number];
type Risk = NonNullable<ProjectAlignment["risks"]>[number];
type GapRow = NonNullable<ProjectAlignment["gaps"]>[number];

export default function ProjectAlignmentReport() {
  const { t, i18n } = useTranslation(["reports", "common", "grc"]);
  const { formatDate } = useDateFormat();
  const errorText = useErrorText();
  const { user } = useAuthContext();
  const { text, typeName } = useFieldValue();
  const [params, setParams] = useSearchParams();
  const projectId = params.get("project");
  const [picked, setPicked] = useState<CardOption | null>(null);
  const [version, setVersion] = useState(0);
  const [chosen, setChosen] = useState<string | null>(null);
  const [exportFailure, setExportFailure] = useState<string | null>(null);

  const mayRead = isGovorg() && hasPermission(user?.permissions, "assessments.view");
  const list = useApiQuery<StoredAssessment[]>(
    projectId && mayRead
      ? `/architecture-assessments?kind=project_alignment&subject_card_id=${encodeURIComponent(projectId)}`
      : null,
    { refetchKey: version, keepPreviousData: false },
  );
  const current = list.data?.find((a) => a.id === chosen)?.id ?? list.data?.[0]?.id ?? null;
  const stored = useApiQuery<StoredAssessment>(current ? `/architecture-assessments/${current}` : null, {
    refetchKey: version,
    keepPreviousData: false,
  });

  const cols = useMemo(() => {
    const paths = (o: Objective) =>
      o.paths
        .map((p) => (p.initiative ? t("govorg.strategy.through", { name: p.initiative.name }) : t("govorg.strategy.direct")))
        .join("; ");
    const objectives: Column<Objective>[] = [
      { label: t("govorg.strategy.objective"), text: (r) => r.name, cell: (r) => <CardLinks cards={[r]} /> },
      { label: t("govorg.align.path"), text: paths },
    ];
    const changes: Column<Change>[] = [
      { label: t("govorg.card"), text: (r) => r.card.name, cell: (r) => <CardLinks cards={[r.card]} /> },
      { label: t("govorg.change.action"), text: (r) => text("changeAction", r.action) },
      { label: t("govorg.align.alsoUsed"), text: (r) => t(r.also_used ? "common:labels.yes" : "common:labels.no") },
      { label: t("govorg.state"), text: (r) => t(`common:architectureState.${r.card_state}`, r.card_state) },
      { label: t("govorg.change.delivery"), text: (r) => text("deliveryStatus", r.delivery_status) },
      { label: t("govorg.evidence"), text: (r) => r.evidence ?? (r.evidence_missing ? t("govorg.change.evidenceMissing") : null) },
      { label: t("govorg.owners"), text: (r) => names(r.owners), cell: (r) => <CardLinks cards={r.owners} /> },
    ];
    const used: Column<CardRef>[] = [
      { label: t("govorg.card"), text: (r) => r.name },
      { label: t("govorg.type"), text: (r) => typeName(r.type) },
    ];
    const uses: Column<Use>[] = [
      { label: t("govorg.align.deployment"), text: (r) => r.asset.name, cell: (r) => <CardLinks cards={[r.asset]} /> },
      { label: t("govorg.align.product"), text: (r) => r.product.name, cell: (r) => <CardLinks cards={[r.product]} /> },
      { label: t("govorg.align.standard"), text: (r) => r.standard },
      {
        label: t("govorg.result"),
        text: (r) => t(`govorg.standard.${r.result}`),
        cell: (r) => <StatusChip label={t(`govorg.standard.${r.result}`)} tone={ALIGNMENT_TONE[r.result]} />,
      },
    ];
    const risks: Column<Risk>[] = [
      { label: t("govorg.align.risk"), text: (r) => `${r.reference} ${r.title}` },
      { label: t("govorg.status"), text: (r) => t(`grc:risks.status.${r.status}`, r.status) },
      { label: t("govorg.align.level"), text: (r) => (r.level ? t(`grc:risks.level.${r.level}`, r.level) : null) },
      { label: t("govorg.align.on"), text: (r) => names(r.cards), cell: (r) => <CardLinks cards={r.cards} /> },
    ];
    const gaps: Column<GapRow>[] = [
      { label: t("govorg.gap.reference"), text: (r) => r.reference },
      { label: t("govorg.capability.capability"), text: (r) => r.card.name, cell: (r) => <CardLinks cards={[r.card]} /> },
      { label: t("govorg.status"), text: (r) => t(`govorg.gap.status.${r.status}`) },
    ];
    const criteria: Column<StoredItem>[] = [
      { label: t("govorg.align.criterion"), text: (r) => t(`govorg.criterion.${r.criterion}`, r.criterion) },
      { label: t("govorg.result"), text: (r) => t(`govorg.alignment.${r.result}`) },
      { label: t("govorg.evidence"), text: (r) => r.evidence },
    ];
    return { objectives, changes, used, uses, risks, gaps, criteria };
  }, [t, text, typeName]);

  const assessment = stored.data ?? null;
  const sheets = (d: ProjectAlignment): ExportSheet[] => [
    ...(assessment ? [sheet(t("govorg.align.criteria"), cols.criteria, assessment.items ?? [])] : []),
    sheet(t("govorg.align.objectives"), cols.objectives, d.objectives),
    sheet(t("govorg.align.changes"), cols.changes, d.changes),
    sheet(t("govorg.align.onlyUses"), cols.used, d.only_used),
    ...(d.standards ? [sheet(t("govorg.align.standards"), cols.uses, d.standards.uses)] : []),
    ...(d.risks ? [sheet(t("govorg.align.risks"), cols.risks, d.risks)] : []),
    ...(d.gaps ? [sheet(t("govorg.align.gaps"), cols.gaps, d.gaps)] : []),
  ];

  const word = async (d: ProjectAlignment) => {
    setExportFailure(null);
    try {
      // The Word library is large; only a reader who exports needs it.
      const { exportAlignmentDocx } = await import("./alignmentDocx");
      await exportAlignmentDocx({
        title: `${t("govorg.align.title")}: ${d.project.name}`,
        lines: [
          organizationName(),
          assessment
            ? `${assessment.title} · ${t(`govorg.assessmentStatus.${assessment.status}`)} · ${formatDate(assessment.as_of)}`
            : t("govorg.align.none"),
          ...(assessment ? [`${t("govorg.assess.scope")}: ${assessment.scope}`] : []),
          ...(assessment?.decided_by
            ? [
                `${t("govorg.decidedBy")}: ${assessment.decided_by.display_name}` +
                  (assessment.decision_note ? ` · ${assessment.decision_note}` : ""),
              ]
            : []),
          t("govorg.align.notFunding"),
          ...(d.restricted ? [t("govorg.restricted")] : []),
        ],
        sheets: sheets(d),
        empty: t("govorg.none"),
        rtl: isRtlLocale(i18n.language),
        filename: `project-alignment_${todayIsoDate()}.docx`,
      });
    } catch (err) {
      setExportFailure(errorText(err));
    }
  };

  return (
    <GovorgReport<ProjectAlignment>
      title={t("govorg.align.title")}
      icon="handshake"
      help={t("govorg.align.help")}
      path={projectId ? `/reports/govorg/project-alignment/${encodeURIComponent(projectId)}` : null}
      refetchKey={version}
      toolbar={(d) => (
        <Box sx={{ minWidth: 320 }}>
          <CardPicker
            types={typeKey("delivery")}
            label={t("govorg.project")}
            value={picked?.id === projectId ? picked : d?.project.id === projectId ? d.project : null}
            onChange={(card) => {
              setPicked(card);
              setChosen(null);
              setParams(card ? { project: card.id } : {}, { replace: true });
            }}
          />
        </Box>
      )}
      sheets={sheets}
    >
      {(d) => (
        <>
          <Box sx={{ display: "flex", gap: 2, flexWrap: "wrap", alignItems: "center", mb: 2 }}>
            <Typography variant="h6" component="h2" sx={{ flex: 1 }}>
              <CardLinks cards={[d.project]} />
            </Typography>
            <Button variant="outlined" onClick={() => word(d)}>
              {t("govorg.align.word")}
            </Button>
          </Box>
          {exportFailure && <Alert severity="error" sx={{ mb: 2 }}>{exportFailure}</Alert>}
          <Alert severity="info" variant="outlined" sx={{ mb: 2 }}>
            {t("govorg.align.notFunding")}
          </Alert>
          <Metrics
            items={[
              { label: t("govorg.align.objectives"), value: d.objectives.length },
              {
                label: t("govorg.align.affected"),
                value: d.summary.affected,
                help: t("govorg.align.affectedHelp", { changed: d.summary.changed, used: d.summary.only_used }),
              },
              {
                label: t("govorg.align.changes"),
                value: d.changes.length,
                help: t("govorg.align.deliveredHelp", { n: d.summary.delivered }),
              },
              { label: t("govorg.align.breaches"), value: d.standards ? (d.standards.results.non_compliant ?? 0) : "—" },
              { label: t("govorg.align.risks"), value: d.risks ? d.risks.length : "—" },
            ]}
          />
          <Typography variant="body2" sx={{ mb: 1 }}>
            {t("govorg.gate.gate")}: {t(`govorg.gate.state.${d.gate}`)} · {t("govorg.gate.approvalNow")}: {t(`govorg.gate.approval.${d.approval}`)}
          </Typography>
          {d.project.cancelled && <Alert severity="warning" sx={{ mb: 1 }}>{t("govorg.align.cancelled")}</Alert>}
          {d.objectives.length === 0 && <Alert severity="warning" sx={{ mb: 1 }}>{t("govorg.error.no_trace")}</Alert>}
          {d.changes.length === 0 && <Alert severity="warning" sx={{ mb: 1 }}>{t("govorg.error.no_change")}</Alert>}
          {mayRead && (
            <>
              {(list.data?.length ?? 0) > 1 && (
                <TextField select size="small" label={t("govorg.align.version")} value={current ?? ""} onChange={(e) => setChosen(e.target.value)} sx={{ my: 1, minWidth: 280 }}>
                  {list.data?.map((a) => (
                    <MenuItem key={a.id} value={a.id}>
                      {formatDate(a.as_of)} · {t(`govorg.assessmentStatus.${a.status}`)} · {a.title}
                    </MenuItem>
                  ))}
                </TextField>
              )}
              {(list.error || stored.error) && <Alert severity="error">{errorText(list.error ?? stored.error)}</Alert>}
              {list.data && !stored.loading && (
                <AlignmentAssessment
                  subject={{ kind: "project_alignment", card: d.project, criteria: d.criteria }}
                  rights={d}
                  stored={assessment}
                  board={d.board}
                  onChanged={(id) => {
                    setChosen(id);
                    setVersion((v) => v + 1);
                  }}
                />
              )}
            </>
          )}
          <Typography variant="body2" sx={{ mb: 2 }}>
            {t("govorg.owners")}: <CardLinks cards={d.owners} /> · {t("govorg.align.onlyUses")}: <CardLinks cards={d.only_used} /> ·{" "}
            {t("govorg.align.dependsOn")}: <CardLinks cards={d.depends_on} />
          </Typography>
          <ReportTable title={t("govorg.align.objectives")} columns={cols.objectives} rows={d.objectives} rowKey={(r) => r.id} empty={t("govorg.none")} />
          <ReportTable title={t("govorg.align.changes")} columns={cols.changes} rows={d.changes} rowKey={(r) => `${r.card.id}|${r.action}`} empty={t("govorg.none")} />
          {d.standards && (
            <ReportTable title={t("govorg.align.standards")} columns={cols.uses} rows={d.standards.uses} rowKey={(r) => `${r.asset.id}|${r.product.id}|${r.standard}`} empty={t("govorg.none")} />
          )}
          {d.risks && <ReportTable title={t("govorg.align.risks")} columns={cols.risks} rows={d.risks} rowKey={(r) => r.id} empty={t("govorg.none")} />}
          {d.gaps && <ReportTable title={t("govorg.align.gaps")} columns={cols.gaps} rows={d.gaps} rowKey={(r) => r.id} empty={t("govorg.none")} />}
        </>
      )}
    </GovorgReport>
  );
}
