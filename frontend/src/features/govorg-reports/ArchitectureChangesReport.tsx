/** Architecture changes, transitions and the roadmap (FC05-10). */
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Typography from "@mui/material/Typography";
import { api } from "@/api/client";
import { hasPermission } from "@/components/RequirePermission";
import { useAuthContext } from "@/hooks/AuthContext";
import { useDateFormat } from "@/hooks/useDateFormat";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useTypeLabel } from "@/hooks/useResolveLabel";
import { typeKey } from "@/lib/semantics";
import { eaLayers, useLayerName } from "@/features/layers/shared";
import ActionDialog, { type Action } from "./ActionDialog";
import { CardLinks, FilterChips, GovorgReport, Metrics, names, ReportTable, sheet, StatusChip, type Column } from "./parts";
import type { ArchitectureChanges, ChangeFacts, DeliveryRow, DomainChanges } from "./types";
import { useFieldValue } from "./useFieldValue";

type Change = ArchitectureChanges["changes"][number];
type Planned = DeliveryRow & { wave?: string; reason?: "undated" | "not_approved" };

export default function ArchitectureChangesReport() {
  const { t } = useTranslation(["reports", "common"]);
  const { formatDate } = useDateFormat();
  const { types, relationTypes } = useMetamodel();
  const typeLabel = useTypeLabel();
  const { text } = useFieldValue();
  const { user } = useAuthContext();
  const [action, setAction] = useState<Action | null>(null);
  const [version, setVersion] = useState(0);
  const layerName = useLayerName();
  const [domain, setDomain] = useState<string | null>(null);
  const domainName = useCallback(
    (key: string | null) => (key ? layerName(key) : t("govorg.notRecorded")),
    [layerName, t],
  );
  /** The domains in the order of the architecture layers, an unknown one last. */
  const inOrder = (rows: DomainChanges[]) => {
    const order = eaLayers();
    const at = (d: DomainChanges) => (d.domain && order.includes(d.domain) ? order.indexOf(d.domain) : order.length);
    return [...rows].sort((a, b) => at(a) - at(b));
  };
  const domains: Column<DomainChanges>[] = [
    { label: t("govorg.change.domain"), text: (r) => domainName(r.domain) },
    { label: t("govorg.change.changes"), text: (r) => (r.target_recorded ? r.changes : t("govorg.change.noTarget")) },
    ...(["planned", "partly", "delivered", "not_stated"] as const).map(
      (key): Column<DomainChanges> => ({
        label: t(`govorg.change.scope.${key}`),
        text: (r) => (r.target_recorded ? r[key] : "—"),
      }),
    ),
    { label: t("govorg.change.untraced"), text: (r) => (r.target_recorded ? r.untraced : "—") },
    { label: t("govorg.change.baselineMissing"), text: (r) => (r.target_recorded ? r.baseline_missing : "—") },
  ];
  const mayLink = hasPermission(user?.permissions, "relations.manage");

  const facts = useMemo(
    () => (c: ChangeFacts) =>
      [
        text("changeAction", c.action),
        c.state && t(`common:architectureState.${c.state}`, c.state),
        text("deliveryStatus", c.delivery_status),
        c.evidence_missing && t("govorg.change.evidenceMissing"),
      ]
        .filter(Boolean)
        .join(" · "),
    [t, text],
  );

  const linkProject = useMemo(
    () => (row: Change) => {
      const project = typeKey("delivery");
      // The relationship that states a change, never the one that states use.
      const change = relationTypes.find(
        (rt) =>
          rt.source_type_key === project &&
          rt.target_type_key === row.type &&
          rt.attributes_schema?.some((f) => f.key === "changeAction"),
      );
      const actions = change?.attributes_schema?.find((f) => f.key === "changeAction")?.options ?? [];
      if (!change) return;
      setAction({
        title: t("govorg.change.linkTitle", { name: row.name }),
        help: t("govorg.change.linkHelp"),
        fields: [
          { key: "project", label: t("govorg.project"), kind: "card", type: project, required: true },
          {
            key: "action",
            label: t("govorg.change.action"),
            kind: "choice",
            required: true,
            options: actions.map((o) => ({ value: o.key, label: text("changeAction", o.key) })),
          },
        ],
        run: (v) =>
          api.post("/relations", {
            type: change.key,
            source_id: v.project,
            target_id: row.id,
            // Linking proposes a change; delivery is recorded only later (GD-14).
            attributes: {
              changeAction: v.action,
              architectureState: row.state === "transition" ? "transition" : "target",
              deliveryStatus: "proposed",
            },
          }),
      });
    },
    [relationTypes, t, text],
  );

  const columns = useMemo<Column<Change>[]>(
    () => [
      { label: t("govorg.card"), text: (r) => r.name, cell: (r) => <CardLinks cards={[r]} /> },
      {
        label: t("govorg.type"),
        text: (r) => {
          const type = types.find((x) => x.key === r.type);
          return type ? typeLabel(type) : r.type;
        },
      },
      { label: t("govorg.change.domain"), text: (r) => domainName(r.domain) },
      { label: t("govorg.state"), text: (r) => t(`common:architectureState.${r.state}`, r.state) },
      {
        label: t("govorg.change.delivery"),
        text: (r) => t(`govorg.change.scope.${r.delivery}`),
        cell: (r) => <StatusChip label={t(`govorg.change.scope.${r.delivery}`)} tone={r.delivery === "delivered" ? "success" : "default"} />,
      },
      { label: t("govorg.change.action"), text: (r) => r.actions.map((a) => text("changeAction", a)).join(", ") || "—" },
      {
        label: t("govorg.change.baseline"),
        text: (r) => r.baseline?.name ?? (r.baseline_missing ? t("govorg.change.baselineMissing") : null),
        cell: (r) =>
          r.baseline ? (
            <CardLinks cards={[r.baseline]} />
          ) : r.baseline_missing ? (
            <StatusChip label={t("govorg.change.baselineMissing")} tone="warning" />
          ) : (
            "—"
          ),
      },
      {
        label: t("govorg.change.projects"),
        text: (r) => r.projects.map((p) => `${p.name} (${facts(p)})`).join("; "),
        cell: (r) => (
          <>
            {r.projects.map((p) => (
              <Box key={p.id}>
                <CardLinks cards={[p]} />
                <Typography variant="caption" color="text.secondary" component="div">
                  {facts(p)}
                  {p.end_date && ` · ${formatDate(p.end_date)}`}
                </Typography>
              </Box>
            ))}
            {!r.traced && <StatusChip label={t("govorg.change.untraced")} tone="warning" />}
            {mayLink && (
              <Button size="small" onClick={() => linkProject(r)}>
                {t("govorg.change.link")}
              </Button>
            )}
          </>
        ),
      },
      {
        label: t("govorg.change.objectives"),
        text: (r) => names(r.projects.flatMap((p) => p.objectives)),
        cell: (r) => (
          <CardLinks
            cards={[...new Map(r.projects.flatMap((p) => p.objectives).map((o) => [o.id, o])).values()]}
          />
        ),
      },
      { label: t("govorg.change.usedBy"), text: (r) => names(r.used_by), cell: (r) => <CardLinks cards={r.used_by} /> },
    ],
    [t, types, typeLabel, text, facts, formatDate, mayLink, linkProject, domainName],
  );

  const planned = useMemo<Column<Planned>[]>(
    () => [
      {
        label: t("govorg.change.wave"),
        text: (r) => r.wave ?? t(`govorg.change.reason.${r.reason}`),
      },
      { label: t("govorg.project"), text: (r) => r.name, cell: (r) => <CardLinks cards={[r]} /> },
      { label: t("govorg.status"), text: (r) => text("projectStatus", r.status) },
      {
        label: t("govorg.change.dates"),
        text: (r) => [r.start_date, r.end_date].map((d) => (d ? formatDate(d) : "—")).join(" – "),
      },
      {
        label: t("govorg.change.transitions"),
        text: (r) => r.transitions.map((x) => `${x.card.name} (${facts(x)})`).join("; "),
        cell: (r) =>
          r.transitions.length === 0
            ? t("govorg.change.noTransition")
            : r.transitions.map((x) => (
                <Box key={x.card.id}>
                  <CardLinks cards={[x.card]} />
                  <Typography variant="caption" color="text.secondary" component="div">
                    {facts(x)}
                  </Typography>
                </Box>
              )),
      },
    ],
    [t, text, facts, formatDate],
  );
  const roadmap = (d: ArchitectureChanges): Planned[] =>
    d.waves.flatMap((w) => w.projects.map((p) => ({ ...p, wave: w.wave })));

  return (
    <>
      <GovorgReport<ArchitectureChanges>
        title={t("govorg.change.title")}
        icon="join_inner"
        help={t("govorg.change.help")}
        path="/reports/govorg/changes"
        refetchKey={version}
        sheets={(d) => [
          sheet(t("govorg.change.byDomain"), domains, inOrder(d.domains)),
          sheet(t("govorg.change.changes"), columns, d.changes),
          sheet(t("govorg.change.roadmap"), planned, roadmap(d)),
          sheet(t("govorg.change.backlog"), planned, d.backlog),
        ]}
      >
        {(d) => (
          <>
            <Metrics
              items={[
                { label: t("govorg.change.changes"), value: d.summary.changes },
                { label: t("govorg.change.scope.planned"), value: d.summary.planned },
                { label: t("govorg.change.scope.partly"), value: d.summary.partly },
                { label: t("govorg.change.scope.delivered"), value: d.summary.delivered },
                { label: t("govorg.change.traced"), value: d.summary.traced },
                { label: t("govorg.change.untraced"), value: d.summary.untraced },
                { label: t("govorg.change.withoutObjective"), value: d.summary.without_objective },
                { label: t("govorg.change.baselineMissing"), value: d.summary.baseline_missing },
                { label: t("govorg.change.backlog"), value: d.summary.backlog },
              ]}
            />
            <ReportTable title={t("govorg.change.byDomain")} columns={domains} rows={inOrder(d.domains)} rowKey={(r) => r.domain ?? ""} empty={t("govorg.none")} />
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2, maxWidth: 900 }}>
              {t("govorg.change.domainHelp")}
            </Typography>
            <FilterChips
              label={t("govorg.change.domainFilter")}
              options={inOrder(d.domains)
                .filter((r) => r.changes > 0)
                .map((r) => ({ key: r.domain ?? "", label: domainName(r.domain), count: r.changes }))}
              value={domain}
              onChange={setDomain}
            />
            <ReportTable title={t("govorg.change.changes")} columns={columns} rows={d.changes.filter((r) => domain === null || (r.domain ?? "") === domain)} rowKey={(r) => r.id} empty={t("govorg.change.empty")} />
            <ReportTable title={t("govorg.change.roadmap")} columns={planned} rows={roadmap(d)} rowKey={(r) => r.id} empty={t("govorg.change.noWaves")} />
            <ReportTable title={t("govorg.change.backlog")} columns={planned} rows={d.backlog} rowKey={(r) => r.id} empty={t("govorg.none")} />
          </>
        )}
      </GovorgReport>
      {action && <ActionDialog action={action} onClose={() => setAction(null)} onDone={() => setVersion((v) => v + 1)} />}
    </>
  );
}
