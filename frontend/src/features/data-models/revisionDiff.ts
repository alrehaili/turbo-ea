import type { DmContent, DmRevisionChangeGroup, DmRevisionDifference, DmView } from "@/types";

const collections = ["entities", "attributes", "keys", "relationships", "traces", "context_refs", "groups", "concept_relationships", "links"] as const;
// Read-model decorations describe live inventory, not changes to the saved model.
const decorations = new Set(["card", "domain_card", "to_entity_name", "target_missing", "captured", "card_missing", "to_model"]);
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (record(v)) return JSON.stringify(Object.keys(v).sort().map((k) => [k, stable(v[k])]));
  return JSON.stringify(v) ?? "undefined";
}
function fields(before: Record<string, unknown>, after: Record<string, unknown>, prefix = ""): DmRevisionDifference["fields"] {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].sort().flatMap((key) => {
    const path = prefix ? `${prefix}.${key}` : key;
    const a = before[key], b = after[key];
    if (stable(a) === stable(b)) return [];
    if (record(a) && record(b)) return fields(a, b, path);
    return [{ path, before: a, after: b }];
  });
}
function clean(row: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(row).filter(([k]) => k !== "id" && !decorations.has(k)));
}

/** Compare full, permission-shaped snapshots by stable object id; preserve member/FK order. */
export function revisionDiff(before: DmContent, after: DmContent, beforeViews: DmView[] = [], afterViews: DmView[] = []): DmRevisionDifference[] {
  const changes: DmRevisionDifference[] = [];
  const names = new Map<string, string>();
  for (const content of [before, after]) {
    for (const [id, card] of Object.entries(content.card_labels ?? {})) names.set(id, card.name);
    for (const key of collections) for (const row of content[key] ?? []) {
      if ("name" in row && typeof row.name === "string") names.set(row.id, row.name);
      if ("card" in row && row.card) names.set(row.card_id, row.card.name);
    }
  }
  function compare(collection: string, left: Record<string, unknown>[], right: Record<string, unknown>[]) {
    const a = new Map(left.map((r) => [String(r.id), r]));
    const b = new Map(right.map((r) => [String(r.id), r]));
    for (const id of [...new Set([...a.keys(), ...b.keys()])].sort()) {
      const old = a.get(id), next = b.get(id), row = next ?? old!;
      const delta = fields(old ? clean(old) : {}, next ? clean(next) : {});
      if (!delta.length && old && next) continue;
      const owner = typeof row.entity_id === "string" ? names.get(row.entity_id) : undefined;
      const label = typeof row.name === "string" && row.name ? row.name : names.get(String(row.entity_id)) ?? names.get(String(row.source_entity_id)) ?? names.get(String(row.card_id)) ?? id;
      changes.push({ collection, id, name: owner && owner !== label ? `${owner} / ${label}` : label, status: !old ? "added" : !next ? "removed" : "changed", fields: delta });
    }
  }
  for (const key of collections) compare(key, (before[key] ?? []) as unknown as Record<string, unknown>[], (after[key] ?? []) as unknown as Record<string, unknown>[]);
  compare("views", beforeViews.map((v) => ({ id: v.id, name: v.name, elements: v.elements })), afterViews.map((v) => ({ id: v.id, name: v.name, elements: v.elements })));
  return changes;
}

/** Assign every model difference once, to its owning/referencing table or the shared group. */
export function groupRevisionChanges(changes: DmRevisionDifference[], before: DmContent, after: DmContent): DmRevisionChangeGroup[] {
  const owners = new Map<string, string>();
  const entities = new Map<string, string>();
  for (const content of [before, after]) {
    for (const e of content.entities) entities.set(e.id, e.name);
    for (const key of collections) for (const row of content[key] ?? []) {
      const r = row as unknown as Record<string, unknown>;
      const owner = key === "entities" ? row.id : r.entity_id ?? r.child_entity_id ?? r.source_entity_id;
      if (typeof owner === "string") owners.set(`${key}:${row.id}`, owner);
    }
  }
  const groups = new Map<string, DmRevisionChangeGroup>();
  const entityChanges = new Map(changes.filter((d) => d.collection === "entities").map((d) => [d.id, d]));
  for (const change of changes) {
    if (change.collection === "views") continue;
    const owner = owners.get(`${change.collection}:${change.id}`);
    const id = owner && entities.has(owner) ? owner : "shared";
    let group = groups.get(id);
    if (!group) {
      const entityChange = entityChanges.get(id);
      group = { id, name: entities.get(id) ?? "", status: entityChange?.status ?? "changed", changes: [] };
      groups.set(id, group);
    }
    group.changes.push(change);
  }
  return [...groups.values()].sort((a, b) => a.id === "shared" ? 1 : b.id === "shared" ? -1 : a.name.localeCompare(b.name));
}
