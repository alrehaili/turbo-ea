/** The viewpoints that follow several relationships, as one table each (WP3.6). */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import Typography from "@mui/material/Typography";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useTypeLabel } from "@/hooks/useResolveLabel";
import { GovorgReport, ReportTable, sheet, type Column } from "./parts";
import { PathLinks, usePathText } from "./PathLinks";
import type { CardRef } from "./types";
import { useFieldValue } from "./useFieldValue";

type View = "journeys" | "mandates" | "hosting" | "security" | "modules" | "circuits";
type Cell = CardRef[] | string[] | string | number | null | undefined;
type Row = { id: string } & Record<string, Cell>;
interface Structure {
  rows: Row[];
  restricted: boolean;
}

const VIEWS: Record<View, { icon: string; columns: string[] }> = {
  journeys: {
    icon: "route",
    columns: [
      "journey",
      "personas",
      "services",
      "phase",
      "step",
      "communicationChannel",
      "applications",
      "associatedGaps",
      "improvementOpportunities",
      "priority",
    ],
  },
  mandates: { icon: "badge", columns: ["unit", "mandates", "position", "positionMandates"] },
  hosting: { icon: "dns", columns: ["datacenter", "facilityLocation", "kind", "assets", "applications"] },
  security: { icon: "shield", columns: ["securityFunction", "kind", "assets", "datacenters", "applications"] },
  modules: { icon: "widgets", columns: ["application", "module", "functions"] },
  circuits: {
    icon: "lan",
    columns: ["circuit", "datacenters", "connected", "providers", "linkRole", "linkTechnology", "bandwidthMbps"],
  },
};
const isCards = (cell: Cell): cell is CardRef[] => Array.isArray(cell) && typeof cell[0] === "object";

export default function StructureViewReport({ view }: { view: View }) {
  const { t } = useTranslation("reports");
  const { types } = useMetamodel();
  const typeLabel = useTypeLabel();
  const { text } = useFieldValue();
  const pathText = usePathText();
  const columns = useMemo(
    () =>
      VIEWS[view].columns.map((key): Column<Row> => {
        // A security service keeps its function in a field of its own.
        const read = (r: Row) =>
          key === "securityFunction" && r.securityServiceFunction
            ? { field: "securityServiceFunction", cell: r.securityServiceFunction }
            : { field: key, cell: r[key] };
        const plain = (r: Row): string => {
          const { field, cell } = read(r);
          if (isCards(cell))
            return cell
              .map((c) => (c.path ? t("govorg.view.exportPath", { name: c.name, path: pathText(c) }) : c.name))
              .join(", ");
          if (key === "kind") {
            const type = types.find((x) => x.key === cell);
            return type ? typeLabel(type) : "—";
          }
          if (Array.isArray(cell)) {
            const listed = (cell as string[]).map((v) => text(field, v)).join(", ");
            return listed || (key === "securityFunction" ? t("govorg.notRecorded") : "—");
          }
          return cell === null || cell === undefined || cell === "" ? "—" : String(cell);
        };
        return {
          label: t(`govorg.view.col.${key}`),
          text: plain,
          cell: (r) => {
            const { cell } = read(r);
            return isCards(cell) ? <PathLinks cards={cell} pathText={pathText} /> : plain(r);
          },
        };
      }),
    [t, text, types, typeLabel, pathText, view],
  );
  const title = t(`govorg.view.title.${view}`);

  return (
    <GovorgReport<Structure>
      key={view}
      title={title}
      icon={VIEWS[view].icon}
      help={t(`govorg.view.help.${view}`)}
      path={`/reports/govorg/views/${view}`}
      sheets={(d) => [sheet(title, columns, d.rows)]}
    >
      {(d) => (
        <>
          {d.rows.some((r) => Object.values(r).some((c) => isCards(c) && c.some((x) => x.path))) && (
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              {t("govorg.view.pathHelp")}
            </Typography>
          )}
          <ReportTable columns={columns} rows={d.rows} rowKey={(r) => r.id} empty={t("govorg.view.empty")} />
        </>
      )}
    </GovorgReport>
  );
}
