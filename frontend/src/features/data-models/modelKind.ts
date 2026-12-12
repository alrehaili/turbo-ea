import type { DmModelSummary } from "@/types";

type Kind = DmModelSummary["kind"];

/** One icon per model kind: ideas, structure, storage. */
export const MODEL_KIND_ICON: Record<Kind, string> = {
  conceptual: "bubble_chart",
  logical: "account_tree",
  physical: "database",
};

/** The theme palette entry each kind is tinted with (no fixed colours). */
export const MODEL_KIND_PALETTE: Record<Kind, "secondary" | "primary" | "info"> = {
  conceptual: "secondary",
  logical: "primary",
  physical: "info",
};

export const MODEL_KINDS: Kind[] = ["conceptual", "logical", "physical"];
