/**
 * A model's architecture state and how far it can be relied on. "Observed"
 * (read from a catalog) and "not published" are said in words, so neither can
 * be taken for an approved As-Is, To-Be or Transition design.
 */
import { useTranslation } from "react-i18next";
import Chip, { type ChipProps } from "@mui/material/Chip";
import Tooltip from "@mui/material/Tooltip";
import MaterialSymbol from "@/components/MaterialSymbol";
import type { DmModelSummary, DmStanding } from "@/types";

const LOOK: Record<DmStanding, { icon: string; color: ChipProps["color"] }> = {
  observed: { icon: "travel_explore", color: "info" },
  not_stated: { icon: "help", color: "default" },
  proposed: { icon: "edit_note", color: "warning" },
  approved: { icon: "verified", color: "success" },
};

type State = Pick<DmModelSummary, "architecture_state" | "standing" | "published_revision">;

/** "To-Be · Approved, revision 3", "Observed", "Not stated". */
export function useStateText(): (m: State) => string {
  const { t } = useTranslation("diagrams");
  return (m) => {
    const standing = m.standing ?? "not_stated";
    if (standing === "observed" || standing === "not_stated") {
      return t(standing === "observed" ? "dataModels.reverse.observed" : "dataModels.setup.states.none");
    }
    const state = t(`dataModels.setup.states.${m.architecture_state}`);
    return `${state} · ${t(`dataModels.cardLink.standing.${standing}`, { n: m.published_revision })}`;
  };
}

export default function ModelStateChip({ model, ...chip }: { model: State } & Omit<ChipProps, "label" | "icon" | "color">) {
  const { t } = useTranslation("diagrams");
  const text = useStateText();
  const standing = model.standing ?? "not_stated";
  const { icon, color } = LOOK[standing];
  return (
    <Tooltip title={t(`dataModels.cardLink.standingHelp.${standing}`)}>
      <Chip
        size="small"
        variant="outlined"
        color={color}
        icon={<MaterialSymbol icon={icon} size={16} />}
        label={text(model)}
        {...chip}
      />
    </Tooltip>
  );
}
