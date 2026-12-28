/**
 * The answer of `/reports/gap-analysis`: every architecture change, classified
 * once by the server (`services/gap_scope.py`). The gap reports show it from
 * different sides; none of them decides on its own what a change is.
 */
import type { CardRef } from "@/features/govorg-reports/types";

export const CHANGE_KINDS = ["create", "replace", "modify", "retire", "not_recorded"] as const;
export type ChangeKind = (typeof CHANGE_KINDS)[number];

export interface GapWork extends CardRef {
  transition_role: string | null;
  kind: ChangeKind;
  /** The recorded status of the project or initiative itself. */
  status: string | null;
  priority: string | null;
}

export interface GapChange extends CardRef {
  architecture_state: string;
  change_type: string | null;
  /** Null while no metamodel records a priority for a change. */
  priority: string | null;
  /** What the project links say about delivery; null on the standard metamodel. */
  delivery: "planned" | "partly" | "delivered" | "not_stated" | null;
  replaces: CardRef | null;
  initiatives: GapWork[];
}

export interface GapReport {
  buckets: Partial<Record<ChangeKind, GapChange[]>>;
  untraceable: GapChange[];
  summary: { total_changes: number; untraceable: number; delivered: number | null };
}

export interface ClassifiedChange extends GapChange {
  kind: ChangeKind;
}

export function allChanges(report: GapReport): ClassifiedChange[] {
  return CHANGE_KINDS.flatMap((kind) => (report.buckets[kind] ?? []).map((row) => ({ ...row, kind })));
}
