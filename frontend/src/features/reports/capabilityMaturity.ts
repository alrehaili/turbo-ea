/**
 * The maturity heatmap of the Capability Map, read from the capability type's
 * own `maturity` field: its options are the scale, in their order and with
 * their names, so a metamodel that renames or re-words a level is followed.
 *
 * A capability shows the value recorded on it and nothing else. A parent is not
 * averaged from its children and a child does not inherit: neither was assessed.
 */
import type { PaletteMode } from "@mui/material/styles";
import type { CardType, FieldDef, FieldOption } from "@/types";
import { HEAT_EMPTY, heatShade } from "./heatScale";

const MATURITY_FIELD = "maturity";
/** The option that says so in words; an empty value means the same. */
const NOT_ASSESSED = "notAssessed";

export interface MaturityCell {
  key: string;
  /** Null for a capability with no level. */
  option: FieldOption | null;
  fill: string;
}

export interface MaturityScale {
  field: FieldDef;
  /** Lowest first. */
  levels: MaturityCell[];
  notAssessed: MaturityCell;
  cellOf: (attributes: Record<string, unknown> | undefined) => MaturityCell;
}

/** Null when the capability type has no maturity field to colour by. */
export function maturityScale(type: CardType | undefined, mode: PaletteMode): MaturityScale | null {
  const field = type?.fields_schema?.flatMap((s) => s.fields).find((f) => f.key === MATURITY_FIELD);
  const options = (field?.options ?? []).filter((o) => o.key !== NOT_ASSESSED);
  if (!field || options.length === 0) return null;
  // The lowest level is one step up from paper: it is a result, not a blank.
  const levels = options.map((option, i) => ({
    key: option.key,
    option,
    fill: heatShade("better", (i + 1) / options.length, mode),
  }));
  const notAssessed = { key: NOT_ASSESSED, option: null, fill: HEAT_EMPTY };
  return {
    field,
    levels,
    notAssessed,
    cellOf: (attributes) => levels.find((l) => l.key === attributes?.[MATURITY_FIELD]) ?? notAssessed,
  };
}
