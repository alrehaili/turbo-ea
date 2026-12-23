/** The viewpoints that follow several relationships, as one table each (WP3.6). */
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useRelationLabel, useTypeLabel } from "@/hooks/useResolveLabel";
import { GovorgReport, ReportTable, sheet, type Column } from "./parts";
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

/** Every recorded relationship between the row's first card and this one. */
function usePathText() {
  const { relationTypes } = useMetamodel();
  const relationLabel = useRelationLabel();
  return useCallback((card: CardRef): string => {
    if (!card.path) return "";
    const steps = card.path.steps.map((s) => {
      const type = relationTypes.find((r) => r.key === s.relation);
      return `[${type ? relationLabel(type, s.reverse) : s.relation}] ${s.card.name}`;
    });
    return [card.path.start.name, ...steps].join(" → ");
  }, [relationTypes, relationLabel]);
}

/** Cards of a cell; one that is not linked directly is dashed and says its path. */
function PathLinks({ cards, pathText }: { cards: CardRef[]; pathText: (card: CardRef) => string }) {
  return (
    <>
      {cards.map((card, index) => (
        <Box component="span" key={card.id}>
          {index > 0 && ", "}
          {card.path ? (
            <Tooltip title={pathText(card)} describeChild>
              <Link
                component={RouterLink}
                to={`/cards/${card.id}`}
                dir="auto"
                underline="none"
                sx={{ borderBottom: "1px dashed", fontStyle: "italic" }}
              >
                {card.name}
                <MaterialSymbol icon="conversion_path" size={14} style={{ marginInlineStart: 2 }} />
              </Link>
            </Tooltip>
          ) : (
            <Link component={RouterLink} to={`/cards/${card.id}`} dir="auto">
              {card.name}
            </Link>
          )}
        </Box>
      ))}
    </>
  );
}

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
