import type { DmModelSummary } from "@/types";

type Kind = DmModelSummary["kind"];

/** One icon per model kind: ideas, structure, storage. */
export const MODEL_KIND_ICON: Record<Kind, string> = {
  conceptual: "bubble_chart",
  logical: "account_tree",
  physical: "database",
};

/** The theme palette entry each kind is tinted with (no fixed colours). */
export const MODEL_KIND_PALETTE: Record<Kind, "secondary" | "primary" | "success"> = {
  conceptual: "secondary",
  logical: "primary",
  // Not "info": its blue is too close to primary's to tell Logical from Physical.
  physical: "success",
};

export const MODEL_KINDS: Kind[] = ["conceptual", "logical", "physical"];
