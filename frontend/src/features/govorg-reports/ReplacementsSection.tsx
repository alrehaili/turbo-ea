/** Predecessors and their successors, with what still stands in the way (FC05-09). */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import Typography from "@mui/material/Typography";
import { useDateFormat } from "@/hooks/useDateFormat";
import { CardLinks, GovorgReport, names, ReportTable, type Column } from "./parts";
import type { Replacements } from "./types";

type Row = Replacements["replacements"][number];

export default function ReplacementsSection() {
  const { t } = useTranslation(["reports", "common"]);
  const { formatDate } = useDateFormat();
  const columns = useMemo<Column<Row>[]>(() => {
    const side = (key: "predecessor" | "successor"): Column<Row> => ({
      label: t(`govorg.replace.${key}`),
      text: (r) => r[key].name,
      cell: (r) => (
        <>
          <CardLinks cards={[r[key]]} />
          <Typography variant="caption" color="text.secondary" component="div">
            {t(`common:architectureState.${r[key].state}`, r[key].state)}
          </Typography>
        </>
      ),
    });
    return [
      side("predecessor"),
      side("successor"),
      { label: t("govorg.replace.retirement"), text: (r) => (r.retirement_date ? formatDate(r.retirement_date) : null) },
      { label: t("govorg.change.projects"), text: (r) => names(r.projects), cell: (r) => <CardLinks cards={r.projects} /> },
      { label: t("govorg.owners"), text: (r) => names(r.owners), cell: (r) => <CardLinks cards={r.owners} /> },
      { label: t("govorg.replace.dependents"), text: (r) => names(r.dependents), cell: (r) => <CardLinks cards={r.dependents} /> },
      { label: t("govorg.replace.notMoved"), text: (r) => names(r.not_moved), cell: (r) => <CardLinks cards={r.not_moved} /> },
      {
        label: t("govorg.replace.openPoints"),
        text: (r) => r.open_points.map((p) => t(`govorg.replace.open.${p}`)).join("; ") || t("govorg.none"),
      },
    ];
  }, [t, formatDate]);

  return (
    <GovorgReport<Replacements>
      embedded
      title={t("govorg.replace.title")}
      icon="swap_horiz"
      help={t("govorg.replace.help")}
      path="/reports/govorg/replacements"
    >
      {(d) => (
        <ReportTable
          title={t("govorg.replace.title")}
          columns={columns}
          rows={d.replacements}
          rowKey={(r) => `${r.predecessor.id}|${r.successor.id}`}
          empty={t("govorg.replace.empty")}
        />
      )}
    </GovorgReport>
  );
}
