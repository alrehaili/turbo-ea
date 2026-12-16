/**
 * Inventory discovery → ONE command (plan §5.4, WP-C).
 *
 * Pure: the preview dialog owns the choices, this owns the ops. Each kept
 * concept card becomes an entity (its description as the definition) traced
 * back to the card; each kept context card becomes a context reference; each
 * kept inventory relation between two concepts becomes a relationship that
 * remembers the relation it was taken from. Nothing is invented: a pair with
 * no inventory relation gets no relationship, and nothing is matched by name.
 *
 * What a relationship can hold: a relationship joins two entities, so only a
 * relation between two concepts (picked now or already in the model) is
 * stored. Relations that reach a context or domain card are listed by the
 * preview but not stored — how they are drawn is decided with the conceptual
 * canvas (WP-B3), see the Gate 1 report.
 */
import type { DmContent, DmDiscovery, DmDiscoveryCard, DmDiscoveryRelation, DmOp } from "@/types";

export interface CardChoice {
  card: DmDiscoveryCard;
  include: boolean;
  /** Concepts only: the entity's name, editable in the preview. */
  name: string;
}

export interface RelationChoice {
  relation: DmDiscoveryRelation;
  include: boolean;
}

export interface DiscoveryChoices {
  cards: CardChoice[];
  relations: RelationChoice[];
}

/** Why a found relation cannot be added; null when it can. */
export type RelationBlock = "already" | "not_concepts" | "end_excluded" | null;

/** The card each relation end resolves to in the model: the first concept entity traced to it. */
export function entityByCard(content: DmContent): Map<string, string> {
  const out = new Map<string, string>();
  for (const t of content.traces) {
    if (t.mapping_kind === "realizes_concept" && !out.has(t.card_id)) out.set(t.card_id, t.entity_id);
  }
  return out;
}

/** The starting point: everything that can be added is included (relations are facts). */
export function initialChoices(discovery: DmDiscovery): DiscoveryChoices {
  return {
    cards: discovery.cards.map((card) => ({
      card,
      include: !card.in_model && card.role !== "domain",
      name: card.name,
    })),
    relations: discovery.relations.map((relation) => ({
      relation,
      include: !relation.already_in_model && relation.kind === "concept-concept",
    })),
  };
}

/** Whether a card can be added by the preview at all. Domain cards are associated with a group instead (GA-1a). */
export function cardAddable(card: DmDiscoveryCard): boolean {
  return !card.in_model && card.role !== "domain";
}

export function relationBlock(
  rel: DmDiscoveryRelation,
  choices: DiscoveryChoices,
  existing: Map<string, string>,
): RelationBlock {
  if (rel.already_in_model) return "already";
  if (rel.kind !== "concept-concept") return "not_concepts";
  const picked = new Map(choices.cards.map((c) => [c.card.id, c]));
  const present = (cardId: string) => existing.has(cardId) || picked.get(cardId)?.include === true;
  return present(rel.source_id) && present(rel.target_id) ? null : "end_excluded";
}

const fold = (s: string) => s.trim().toLocaleLowerCase();

/** Card ids of kept concepts whose name is empty or clashes with the model or another kept concept. */
export function nameProblems(choices: DiscoveryChoices, existingNames: string[]): Set<string> {
  const kept = choices.cards.filter((c) => c.include && c.card.role === "concept");
  const taken = new Set(existingNames.map(fold));
  const counts = new Map<string, number>();
  kept.forEach((c) => counts.set(fold(c.name), (counts.get(fold(c.name)) ?? 0) + 1));
  return new Set(
    kept
      .filter((c) => !c.name.trim() || taken.has(fold(c.name)) || (counts.get(fold(c.name)) ?? 0) > 1)
      .map((c) => c.card.id),
  );
}

export interface DiscoveryPlan {
  ops: DmOp[];
  /** New concept entity ids, in choice order, for placing them on the canvas. */
  entityIds: string[];
  /** New context reference ids, in choice order. */
  contextIds: string[];
}

export function buildDiscoveryOps(
  choices: DiscoveryChoices,
  content: DmContent,
  newId: () => string = () => crypto.randomUUID(),
): DiscoveryPlan {
  const existing = entityByCard(content);
  const entityOf = new Map(existing);
  const ops: DmOp[] = [];
  const entityIds: string[] = [];
  const contextIds: string[] = [];
  let ordinal = (content.context_refs ?? []).reduce((n, c) => Math.max(n, c.ordinal + 1), 0);

  for (const c of choices.cards) {
    if (!c.include || !cardAddable(c.card)) continue;
    if (c.card.role === "concept") {
      const id = newId();
      entityIds.push(id);
      entityOf.set(c.card.id, id);
      ops.push(
        { op: "entity.create", id, name: c.name.trim(), definition: c.card.description?.trim() || null },
        { op: "trace.create", id: newId(), entity_id: id, card_id: c.card.id, mapping_kind: "realizes_concept" },
      );
    } else {
      const id = newId();
      contextIds.push(id);
      ops.push({ op: "context.create", id, card_id: c.card.id, role: "context", ordinal: ordinal++ });
    }
  }

  for (const r of choices.relations) {
    if (!r.include || relationBlock(r.relation, choices, existing) !== null) continue;
    const rel = r.relation;
    ops.push({
      op: "relationship.create",
      id: newId(),
      name: rel.label,
      reverse_name: rel.reverse_label || null,
      // The relation is stored in its type's direction: its source is the parent end.
      parent_entity_id: entityOf.get(rel.source_id),
      child_entity_id: entityOf.get(rel.target_id),
      directed: true,
      // The inventory says that two cards relate, never how many of each.
      cardinality_known: false,
      source_relation: { type: rel.type, source_id: rel.source_id, target_id: rel.target_id },
    });
  }
  return { ops, entityIds, contextIds };
}
