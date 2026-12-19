/**
 * The Level 1 relationship form (plan §5.6, proposal §5.2), kept pure so the
 * dialog and its tests share one definition of what a valid relationship is
 * and which command saves it.
 *
 * - An end is one concept or one context card, written as ``entity:<id>`` or
 *   ``context:<id>`` so one select can offer both.
 * - Cardinality is optional per end and only between two concepts. Left empty
 *   it is "not stated" — saved as null, never as 0..*.
 * - An inventory relationship keeps its ends and type; only its wording,
 *   direction-free fields and cardinality may change (``DM_INVENTORY_FIXED``).
 * - An edit sends only what changed, so the audit and undo name exactly that.
 */
import type { DmCardinality, DmConceptRelationship, DmContent, DmOp, DmRoles, RelationType } from "@/types";

export const CARDINALITY_VALUES: DmCardinality[] = ["0..1", "1", "0..*", "1..*"];
export const MAX_NAME = 200;

export interface RelationshipForm {
  source: string;
  target: string;
  name: string;
  reverseName: string;
  directed: boolean;
  /** "" = not stated. */
  sourceCardinality: DmCardinality | "";
  targetCardinality: DmCardinality | "";
  definition: string;
  relationType?: string;
}

export type FormProblem = "source" | "target" | "name" | "nameLength" | "reverseNameLength";

export const endKey = (entityId: string | null, contextId: string | null): string =>
  entityId ? `entity:${entityId}` : contextId ? `context:${contextId}` : "";

export function parseEnd(key: string): { entity_id: string | null; context_id: string | null } {
  const [kind, ...rest] = key.split(":");
  const id = rest.join(":");
  if (!id) return { entity_id: null, context_id: null };
  return kind === "entity" ? { entity_id: id, context_id: null } : kind === "context" ? { entity_id: null, context_id: id } : { entity_id: null, context_id: null };
}

export const isConceptEnd = (key: string) => key.startsWith("entity:");

export function emptyForm(source = "", target = ""): RelationshipForm {
  return {
    source,
    target,
    name: "",
    reverseName: "",
    directed: true,
    sourceCardinality: "",
    targetCardinality: "",
    definition: "",
  };
}

export function formFromRelationship(r: DmConceptRelationship): RelationshipForm {
  return {
    source: endKey(r.source_entity_id, r.source_context_id),
    target: endKey(r.target_entity_id, r.target_context_id),
    name: r.name,
    reverseName: r.reverse_name ?? "",
    directed: r.directed,
    sourceCardinality: r.source_cardinality ?? "",
    targetCardinality: r.target_cardinality ?? "",
    definition: r.definition ?? "",
    relationType: r.relation_type ?? "",
  };
}

/** Cardinality can be stated only when both ends are concepts. */
export const cardinalityAllowed = (f: RelationshipForm) => isConceptEnd(f.source) && isConceptEnd(f.target);

export function formProblems(f: RelationshipForm, content: DmContent): FormProblem[] {
  const out: FormProblem[] = [];
  const exists = (key: string) => {
    const { entity_id, context_id } = parseEnd(key);
    if (entity_id) return content.entities.some((e) => e.id === entity_id);
    if (context_id) return (content.context_refs ?? []).some((c) => c.id === context_id);
    return false;
  };
  if (!exists(f.source)) out.push("source");
  if (!exists(f.target)) out.push("target");
  const name = f.name.trim();
  if (!name) out.push("name");
  else if (name.length > MAX_NAME) out.push("nameLength");
  if (f.reverseName.trim().length > MAX_NAME) out.push("reverseNameLength");
  return out;
}

/** The stored fields a form stands for (ends included). */
function fields(f: RelationshipForm): Record<string, unknown> {
  const s = parseEnd(f.source);
  const t = parseEnd(f.target);
  const allowed = cardinalityAllowed(f);
  return {
    source_entity_id: s.entity_id,
    source_context_id: s.context_id,
    target_entity_id: t.entity_id,
    target_context_id: t.context_id,
    name: f.name.trim(),
    reverse_name: f.reverseName.trim() || null,
    directed: f.directed,
    source_cardinality: allowed ? f.sourceCardinality || null : null,
    target_cardinality: allowed ? f.targetCardinality || null : null,
    definition: f.definition.trim() || null,
    relation_type: f.relationType || null,
  };
}

const END_FIELDS = ["source_entity_id", "source_context_id", "target_entity_id", "target_context_id"];

/**
 * The command that saves the form: a create for a new relationship, an update
 * naming only the fields that changed for an existing one (none → no op).
 */
export function relationshipOps(f: RelationshipForm, existing: DmConceptRelationship | null, newId: () => string): DmOp[] {
  const next = fields(f);
  if (!existing) return [{ op: "concept_relationship.create", id: newId(), ...next }];
  const before = fields(formFromRelationship(existing));
  const changed: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(next)) {
    if (before[k] !== v) changed[k] = v;
  }
  if (existing.origin === "inventory") for (const k of [...END_FIELDS, "relation_type", "directed"]) delete changed[k];
  return Object.keys(changed).length ? [{ op: "concept_relationship.update", id: existing.id, ...changed }] : [];
}

/** Every concept and context card in the model, as end options (concepts first). */
export function endOptions(content: DmContent): { key: string; label: string; kind: "concept" | "context" }[] {
  const concepts = [...content.entities]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((e) => ({ key: `entity:${e.id}`, label: e.name, kind: "concept" as const }));
  const contexts = (content.context_refs ?? [])
    .map((c) => ({
      key: `context:${c.id}`,
      label: c.card?.name ?? content.card_labels?.[c.card_id]?.name ?? c.card_id,
      kind: "context" as const,
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return [...concepts, ...contexts];
}

/** Mirrors manual typed-end rules: linked concepts may realise several cards;
 * an unlinked draft may represent any configured concept-role type. A card
 * whose type this reader cannot see is not ruled out here: the server knows
 * its type and decides on Apply. */
export function relationTypeCompatible(f: RelationshipForm, content: DmContent, roles: DmRoles, type: RelationType): boolean {
  const cardType = (cardId: string, card?: { type?: string | null } | null) => card?.type ?? content.card_labels?.[cardId]?.type ?? null;
  const fits = (actual: string | null, wanted: string) => actual === null || actual === wanted;
  const matches = (key: string, wanted: string) => {
    const end = parseEnd(key);
    if (end.context_id) {
      const ref = content.context_refs?.find((c) => c.id === end.context_id);
      return !!ref && fits(cardType(ref.card_id, ref.card), wanted);
    }
    if (!end.entity_id || !content.entities.some((e) => e.id === end.entity_id)) return false;
    const traces = (content.traces ?? []).filter((trace) => trace.entity_id === end.entity_id && trace.mapping_kind === "realizes_concept");
    return traces.length ? traces.some((trace) => fits(cardType(trace.card_id, trace.card), wanted)) : roles.concept_types.includes(wanted);
  };
  return roles.eligible_relation_types.includes(type.key) && matches(f.source, type.source_type_key) && matches(f.target, type.target_type_key);
}
