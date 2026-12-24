/**
 * The adoption status of a technology standard and its colour. The standard
 * metamodel uses the radar scale; GovOrg uses its own classification list (FC06).
 * Neither is a compliance result.
 */
import { FORK_PALETTE } from "@/theme/tokens";

export const RADAR_STATUSES = ["preferred", "allowed", "tolerated", "sunset", "prohibited"] as const;
/** Innermost ring first, as the server lists them. */
export const GOVORG_CLASSIFICATIONS = [
  "preferred",
  "approved",
  "restricted",
  "under_evaluation",
  "not_assessed",
  "deprecated",
  "prohibited",
] as const;

export const STANDARD_STATUS_COLOR: Record<string, string> = {
  preferred: FORK_PALETTE.green800,
  allowed: FORK_PALETTE.lightBlue700,
  approved: FORK_PALETTE.lightBlue700,
  tolerated: FORK_PALETTE.warningOrange,
  restricted: FORK_PALETTE.warningOrange,
  under_evaluation: FORK_PALETTE.blueGrey600,
  not_assessed: FORK_PALETTE.grey550,
  sunset: FORK_PALETTE.deepOrange800,
  deprecated: FORK_PALETTE.deepOrange800,
  prohibited: FORK_PALETTE.red900,
};

/** The five shared results of an architecture assessment. */
export const RESULTS = [
  "non_compliant",
  "approved_exception",
  "not_assessed",
  "compliant",
  "not_applicable",
] as const;
export type StandardResult = (typeof RESULTS)[number];

/** Not assessed is never green. */
export const RESULT_COLOR: Record<StandardResult, "success" | "error" | "warning" | "default"> = {
  compliant: "success",
  non_compliant: "error",
  approved_exception: "warning",
  not_assessed: "default",
  not_applicable: "default",
};
