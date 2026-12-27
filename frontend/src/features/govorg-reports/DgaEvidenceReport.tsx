/** DGA evidence pack (FC05-23). A mapped requirement is not a met one. */
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import FormControlLabel from "@mui/material/FormControlLabel";
import MenuItem from "@mui/material/MenuItem";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { api } from "@/api/client";
import { useDateFormat } from "@/hooks/useDateFormat";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useCardTypeCategories } from "@/hooks/useCardTypeCategories";
import { useCategoryLabel, useTypeLabel } from "@/hooks/useResolveLabel";
import { isRtlLocale } from "@/i18n";
import { todayIsoDate } from "@/lib/dates";
import ActionDialog, { type Action } from "./ActionDialog";
import { ALIGNMENT_TONE } from "./AlignmentAssessment";
import { CardLinks, GovorgReport, Metrics, pct, ReportTable, sheet, StatusChip, useErrorText, type Column } from "./parts";
import type { EvidencePack, Result } from "./types";

type Row = EvidencePack["requirements"][number];
/** An exception is recorded against a technology deployment, not a requirement. */
const RESULTS: Result[] = ["compliant", "non_compliant", "not_applicable", "not_assessed"];
/** What the reader can narrow the matrix to: the gaps and the exceptions first. */
const SHOWN: Result[] = ["non_compliant", "approved_exception", "not_assessed", "compliant", "not_applicable"];
const EDITABLE = ["draft", "rejected"];

export default function DgaEvidenceReport() {
  const { t, i18n } = useTranslation("reports");
  const { formatDate } = useDateFormat();
  const errorText = useErrorText();
  const { types } = useMetamodel();
  const typeLabel = useTypeLabel();
  const { categories } = useCardTypeCategories();
  const categoryLabel = useCategoryLabel();
  const [draft, setDraft] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [domain, setDomain] = useState("");
  const [result, setResult] = useState("");
  const [version, setVersion] = useState(0);
  const [action, setAction] = useState<Action | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const columns = useMemo<Column<Row>[]>(() => {
    const nameOf = (key: string) => {
      const type = types.find((x) => x.key === key);
      return type ? typeLabel(type) : key;
    };
    const element = (r: Row) => {
      const owner = r.types.map(nameOf);
      if (r.kind !== "relationship") return owner.join(", ");
      return `${owner[0]} – ${r.label?.[i18n.language] ?? r.label?.en} – ${owner[1]}`;
    };
    return [
      { label: t("govorg.evidencePack.requirement"), text: (r) => r.id },
      {
        label: t("govorg.evidencePack.element"),
        text: (r) => `${element(r)} (${r.elements.join("; ")})`,
        cell: (r) => (
          <>
            {element(r)}
            <Typography variant="caption" color="text.secondary" component="div" dir="ltr">
              {r.elements.join("; ")}
            </Typography>
          </>
        ),
      },
      {
        label: t("govorg.result"),
        text: (r) => t(`govorg.evidencePack.resultOf.${r.result}`),
        cell: (r) => <StatusChip label={t(`govorg.evidencePack.resultOf.${r.result}`)} tone={ALIGNMENT_TONE[r.result]} />,
      },
      {
        label: t("govorg.evidencePack.artifact"),
        text: (r) => {
          if (r.artifact_hidden) return t("govorg.evidencePack.artifactHidden");
          return r.artifact && `${r.artifact.name}${r.artifact_approved ? "" : ` (${t("govorg.evidencePack.notApproved")})`}`;
        },
        cell: (r) => (
          <>
            <CardLinks cards={[r.artifact]} empty={r.artifact_hidden ? t("govorg.evidencePack.artifactHidden") : "—"} />
            {r.artifact_approved === false && <StatusChip label={t("govorg.evidencePack.notApproved")} tone="warning" />}
          </>
        ),
      },
      { label: t("govorg.owners"), text: (r) => (r.owners ?? []).map((o) => o.name).join(", ") },
      { label: t("govorg.evidence"), text: (r) => r.evidence },
      { label: t("govorg.evidencePack.recordedBy"), text: (r) => r.recorded_by },
    ];
  }, [t, i18n.language, types, typeLabel]);

  const show = (d: EvidencePack) => d.requirements.filter((r) => (!domain || r.domain === domain) && (!result || r.result === result));
  const domains = (d: EvidencePack) => [...new Set(d.requirements.map((r) => r.domain))].filter((x): x is string => !!x);

  const start: Action = {
    title: t("govorg.evidencePack.start"),
    help: t("govorg.evidencePack.startHelp"),
    fields: [
      { key: "title", label: t("govorg.align.name"), kind: "text", required: true, initial: t("govorg.evidencePack.title") },
      { key: "scope", label: t("govorg.assess.scope"), kind: "long", required: true },
      { key: "as_of", label: t("govorg.assess.date"), kind: "date", required: true, initial: todayIsoDate() },
    ],
    run: async (v) => {
      await api.post("/architecture-assessments", { kind: "dga_evidence", ...v });
      setDraft(true);
    },
  };
  const answer = (d: EvidencePack, row: Row) => {
    // The items of one block share the code in front of their number.
    const code = row.elements[0].match(/^[A-Z]{2}-\d+/)?.[0];
    const same = code && row.kind !== "relationship" ? d.requirements.filter((r) => r.kind !== "relationship" && r.elements[0].startsWith(code)) : [];
    setAction({
      title: row.id,
      help: t("govorg.evidencePack.answerHelp"),
      fields: [
        {
          key: "result",
          label: t("govorg.result"),
          kind: "choice",
          required: true,
          initial: RESULTS.includes(row.result) ? row.result : "not_assessed",
          options: RESULTS.map((r) => ({ value: r, label: t(`govorg.evidencePack.resultOf.${r}`) })),
        },
        {
          key: "card_id",
          label: row.artifact ? t("govorg.evidencePack.replaceArtifact", { name: row.artifact.name }) : t("govorg.evidencePack.artifact"),
          kind: "card",
        },
        { key: "evidence", label: t("govorg.evidence"), kind: "long", initial: row.evidence ?? "", help: t("govorg.evidencePack.evidenceHelp") },
        ...(same.length > 1
          ? [
              {
                key: "reach",
                label: t("govorg.evidencePack.applyTo"),
                kind: "choice" as const,
                required: true,
                initial: "one",
                options: [
                  { value: "one", label: t("govorg.evidencePack.thisOne") },
                  { value: "block", label: t("govorg.evidencePack.wholeBlock", { n: same.length }) },
                ],
              },
            ]
          : []),
      ],
      run: ({ reach, card_id, ...values }) =>
        api.put(`/architecture-assessments/${d.pack?.id}/requirements`, {
          ...values,
          card_id: card_id ?? row.artifact?.id ?? null,
          criteria: reach === "block" ? same.map((r) => r.id) : [row.id],
        }),
    });
  };
  const step = (d: EvidencePack, name: "submit" | "review" | "decide", options?: string[][]): Action => ({
    title: t(`govorg.align.${name}`),
    help: t(`govorg.evidencePack.${name}Help`),
    confirm: t(`govorg.align.${name}`),
    fields: options
      ? [
          { key: "decision", label: t("govorg.decision"), kind: "choice", required: true, options: options.map(([value, label]) => ({ value, label })) },
          { key: "note", label: t("govorg.note"), kind: "long", help: t("govorg.noteHelp") },
        ]
      : [],
    run: async (v) => {
      await api.post(`/architecture-assessments/${d.pack?.id}/${name}`, v);
      if (v.decision === "approved" || v.decision === "conditional") setDraft(false);
    },
  });

  const word = async (d: EvidencePack) => {
    setFailure(null);
    try {
      // The Word library is large; only a reader who exports needs it.
      const { exportAlignmentDocx } = await import("./alignmentDocx");
      const p = d.pack;
      const s = d.summary;
      await exportAlignmentDocx({
        title: t("govorg.evidencePack.title"),
        lines: [
          p ? `${p.title} · ${t(`govorg.assessmentStatus.${p.status}`)} · ${formatDate(p.as_of)} · ${p.rule_version}` : t("govorg.evidencePack.noPack"),
          ...(p ? [`${t("govorg.assess.scope")}: ${p.scope}`] : []),
          ...(p?.reviewed_by ? [t("govorg.assess.by.reviewed", { name: p.reviewed_by })] : []),
          ...(p?.decided_by ? [`${t("govorg.decidedBy")}: ${p.decided_by}${p.decision_note ? ` · ${p.decision_note}` : ""}`] : []),
          `${t("govorg.evidencePack.readiness")}: ${s.readiness_pct === null ? t("govorg.notAssessed") : pct(s.readiness_pct)} · ${t("govorg.ofTotal", { part: s.evidenced, total: s.applicable })}`,
          `${t("govorg.notAssessed")}: ${s.not_assessed} / ${s.source_items}`,
          t(hidden ? "govorg.evidencePack.withHidden" : "govorg.evidencePack.withoutHidden"),
          t("govorg.evidencePack.mappingNote"),
          t("govorg.evidencePack.internalNote"),
          ...(d.restricted ? [t("govorg.restricted")] : []),
        ],
        sheets: [sheet(t("govorg.evidencePack.matrix"), columns, d.requirements)],
        empty: t("govorg.none"),
        rtl: isRtlLocale(i18n.language),
        filename: `dga-evidence_${todayIsoDate()}.docx`,
      });
    } catch (err) {
      setFailure(errorText(err));
    }
  };

  return (
    <>
      <GovorgReport<EvidencePack>
        title={t("govorg.evidencePack.title")}
        icon="folder_check"
        help={t("govorg.evidencePack.help")}
        path={`/reports/govorg/dga-evidence?draft=${draft}&include_hidden=${hidden}`}
        refetchKey={version}
        sheets={(d) => [sheet(t("govorg.evidencePack.matrix"), columns, d.requirements)]}
      >
        {(d) => {
          const editable = d.can_manage && d.pack !== null && EDITABLE.includes(d.pack.status);
          return (
            <>
              {failure && <Alert severity="error" sx={{ mb: 2 }}>{failure}</Alert>}
              <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, alignItems: "center", mb: 2 }}>
                {(d.has_draft || draft) && (
                  <FormControlLabel control={<Switch checked={draft} onChange={(e) => setDraft(e.target.checked)} />} label={t("govorg.evidencePack.showDraft")} />
                )}
                <FormControlLabel control={<Switch checked={hidden} onChange={(e) => setHidden(e.target.checked)} />} label={t("govorg.evidencePack.countHidden")} />
                <TextField select size="small" label={t("govorg.evidencePack.domain")} value={domain} onChange={(e) => setDomain(e.target.value)} sx={{ minWidth: 200 }}>
                  <MenuItem value="">{t("govorg.all")}</MenuItem>
                  {domains(d).map((x) => (
                    <MenuItem key={x} value={x}>{categoryLabel(categories.find((c) => c.key === x)) || x}</MenuItem>
                  ))}
                </TextField>
                <TextField select size="small" label={t("govorg.result")} value={result} onChange={(e) => setResult(e.target.value)} sx={{ minWidth: 220 }}>
                  <MenuItem value="">{t("govorg.all")}</MenuItem>
                  {SHOWN.map((x) => (
                    <MenuItem key={x} value={x}>{t(`govorg.evidencePack.resultOf.${x}`)}</MenuItem>
                  ))}
                </TextField>
                <Button onClick={() => word(d)}>{t("govorg.align.word")}</Button>
                {d.can_manage && !d.has_draft && <Button variant="contained" onClick={() => setAction(start)}>{t("govorg.evidencePack.start")}</Button>}
                {editable && <Button onClick={() => setAction(step(d, "submit"))}>{t("govorg.align.submit")}</Button>}
                {d.pack?.status === "submitted" && d.can_review && (
                  <Button onClick={() => setAction(step(d, "review", [["accept", t("govorg.accept")], ["return", t("govorg.return")]]))}>{t("govorg.align.review")}</Button>
                )}
                {d.pack?.status === "reviewed" && d.can_approve && (
                  <Button
                    onClick={() =>
                      setAction(step(d, "decide", ["approved", "conditional", "rejected"].map((x) => [x, t(`govorg.assessmentStatus.${x}`)])))
                    }
                  >
                    {t("govorg.align.decide")}
                  </Button>
                )}
              </Box>
              <Alert severity={d.pack ? "info" : "warning"} sx={{ mb: 2 }}>
                {d.pack
                  ? `${d.pack.title} · ${t(`govorg.assessmentStatus.${d.pack.status}`)} · ${formatDate(d.pack.as_of)}${d.pack.decided_by ? ` · ${t("govorg.decidedBy")}: ${d.pack.decided_by}` : ""}`
                  : t("govorg.evidencePack.noPack")}
              </Alert>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                {t("govorg.evidencePack.internalNote")}
              </Typography>
              <Metrics
                items={[
                  {
                    label: t("govorg.evidencePack.readiness"),
                    value: d.summary.readiness_pct === null ? t("govorg.notAssessed") : pct(d.summary.readiness_pct),
                    help: t("govorg.ofTotal", { part: d.summary.evidenced, total: d.summary.applicable }),
                  },
                  {
                    label: t("govorg.evidencePack.mapped"),
                    value: d.summary.mapped,
                    help: t("govorg.ofTotal", { part: d.summary.mapped, total: d.summary.source_items }),
                  },
                  { label: t("govorg.evidencePack.missing"), value: d.summary.missing },
                  { label: t("govorg.evidencePack.deviations"), value: d.summary.deviations },
                  { label: t("govorg.evidencePack.resultOf.not_applicable"), value: d.summary.not_applicable },
                  { label: t("govorg.notAssessed"), value: d.summary.not_assessed },
                ]}
              />
              <Typography variant="caption" color="text.secondary">{editable && t("govorg.evidencePack.selectRow")}</Typography>
              <ReportTable
                title={t("govorg.evidencePack.matrix")}
                columns={columns}
                rows={show(d)}
                rowKey={(r) => r.id}
                empty={t("govorg.none")}
                onRow={editable ? (r) => answer(d, r) : undefined}
              />
            </>
          );
        }}
      </GovorgReport>
      {action && <ActionDialog action={action} onClose={() => setAction(null)} onDone={() => setVersion((v) => v + 1)} />}
    </>
  );
}
