/**
 * Finding models on the landing page: which filters its data supports, which
 * models match, and which belong together. Every value comes from the models
 * themselves; a filter with nothing to choose from is not offered.
 */
import { searchRank } from "@/lib/searchRank";
import type { DmModelSummary } from "@/types";

export type StateFilter = "observed" | "current" | "target" | "transition" | "none";

export interface ModelFilters {
  search: string;
  kind: "" | DmModelSummary["kind"];
  status: "" | DmModelSummary["status"];
  state: "" | StateFilter;
  /** The catalog connection an observed model was read from. */
  source: string;
  application: string;
  domain: string;
}

export const NO_FILTERS: ModelFilters = {
  search: "",
  kind: "",
  status: "",
  state: "",
  source: "",
  application: "",
  domain: "",
};

const STATE_ORDER: StateFilter[] = ["observed", "current", "target", "transition", "none"];
const LEVEL: Record<DmModelSummary["kind"], number> = { conceptual: 0, logical: 1, physical: 2 };

export const stateOf = (m: DmModelSummary): StateFilter => m.architecture_state ?? "none";

export function matches(m: DmModelSummary, f: ModelFilters): boolean {
  const q = f.search.trim();
  return (
    (!f.kind || m.kind === f.kind) &&
    (!f.status || m.status === f.status) &&
    (!f.state || stateOf(m) === f.state) &&
    (!f.source || m.source?.connection === f.source) &&
    (!f.application || !!m.applications?.some((c) => c.id === f.application)) &&
    (!f.domain || !!m.domains?.some((c) => c.id === f.domain)) &&
    (!q || searchRank(m.name, q) >= 0 || searchRank(m.description ?? "", q) >= 0)
  );
}

export const isFiltering = (f: ModelFilters): boolean =>
  Object.entries(f).some(([key, value]) => (key === "search" ? value.trim() : value) !== "");

export interface FilterOptions {
  states: StateFilter[];
  sources: string[];
  applications: { id: string; name: string }[];
  domains: { id: string; name: string }[];
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });

function cards(models: DmModelSummary[], key: "applications" | "domains") {
  const found = new Map<string, { id: string; name: string }>();
  for (const m of models) for (const c of m[key] ?? []) found.set(c.id, { id: c.id, name: c.name });
  return [...found.values()].sort(byName);
}

/** What each filter can be set to, from the models themselves. */
export function filterOptions(models: DmModelSummary[]): FilterOptions {
  const states = new Set(models.map(stateOf));
  const sources = new Set(models.flatMap((m) => (m.source ? [m.source.connection] : [])));
  return {
    states: STATE_ORDER.filter((s) => states.has(s)),
    sources: [...sources].sort((a, b) => a.localeCompare(b)),
    applications: cards(models, "applications"),
    domains: cards(models, "domains"),
  };
}

export interface ModelGroups {
  /** Models linked to one another, most conceptual first. */
  related: DmModelSummary[][];
  /** Models linked to none of the others shown. */
  others: DmModelSummary[];
}

/** Put models whose elements are linked together; the given order decides which group comes first. */
export function groupRelated(models: DmModelSummary[]): ModelGroups {
  const byId = new Map(models.map((m) => [m.id, m]));
  const seen = new Set<string>();
  const out: ModelGroups = { related: [], others: [] };
  for (const start of models) {
    if (seen.has(start.id)) continue;
    const group: DmModelSummary[] = [];
    const queue = [start.id];
    seen.add(start.id);
    while (queue.length) {
      const m = byId.get(queue.pop()!)!;
      group.push(m);
      for (const id of m.linked_model_ids ?? []) {
        if (seen.has(id) || !byId.has(id)) continue;
        seen.add(id);
        queue.push(id);
      }
    }
    if (group.length > 1) out.related.push(group.sort((a, b) => LEVEL[a.kind] - LEVEL[b.kind] || byName(a, b)));
    else out.others.push(start);
  }
  return out;
}

/** "demo_db · app": where an observed model was read from, inside its connection. */
export function sourceSchema(source: DmModelSummary["source"]): string {
  return [source?.database, source?.schema].filter(Boolean).join(" · ");
}
