/**
 * Inventory discovery → ONE command (plan §5.4, WP-C).
 *
 * Pure: the preview dialog owns the choices, this owns the ops. Each kept
 * concept card becomes an entity (its description as the definition) traced
 * back to the card; each kept context card becomes a context reference; each
 * kept inventory relation becomes a persisted concept relationship (G1-1,
 * plan §11.8 Q1). Nothing is invented: a pair with no inventory relation gets
 * no relationship, and nothing is matched by name.
 *
 * Each end is the concept entity traced to the card, else its context
 * reference. The op names only the ends and the relation (`inventory`); the
 * server resolves the relation, checks it is eligible and in effect, and
 * stamps the type, names and provenance — a client never sends provenance.
 * A relation reaching a domain card is listed but not stored: a domain is
 * associated with a group instead (GA-1a).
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
export type RelationBlock = "already" | "domain_end" | "end_excluded" | null;

/** The card each relation end resolves to in the model: the first concept entity traced to it. */
export function entityByCard(content: DmContent): Map<string, string> {
  const out = new Map<string, string>();
  for (const t of content.traces) {
    if (t.mapping_kind === "realizes_concept" && !out.has(t.card_id)) out.set(t.card_id, t.entity_id);
  }
  return out;
}

/** The context reference each context card already has in the model. */
export function contextByCard(content: DmContent): Map<string, string> {
  const out = new Map<string, string>();
  for (const c of content.context_refs ?? []) if (!out.has(c.card_id)) out.set(c.card_id, c.id);
  return out;
}

/** Every card the model already holds (a traced concept or a context card), to its record id. */
export function cardsInModel(content: DmContent): Map<string, string> {
  return new Map([...contextByCard(content), ...entityByCard(content)]);
}

const reachesDomain = (rel: DmDiscoveryRelation) => rel.kind.includes("domain");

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
      include: !relation.already_in_model && !reachesDomain(relation),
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
  if (reachesDomain(rel)) return "domain_end";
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
  const contextOf = contextByCard(content);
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
      contextOf.set(c.card.id, id);
      ops.push({ op: "context.create", id, card_id: c.card.id, role: "context", ordinal: ordinal++ });
    }
  }

  // A concept card's end is its entity; a context card's, its reference.
  const end = (cardId: string, side: "source" | "target"): Record<string, string> | null => {
    const entity = entityOf.get(cardId);
    if (entity) return { [`${side}_entity_id`]: entity };
    const context = contextOf.get(cardId);
    return context ? { [`${side}_context_id`]: context } : null;
  };
  const inModel = cardsInModel(content);
  for (const r of choices.relations) {
    if (!r.include || relationBlock(r.relation, choices, inModel) !== null) continue;
    const rel = r.relation;
    const source = end(rel.source_id, "source");
    const target = end(rel.target_id, "target");
    if (!source || !target) continue;
    // Stored in the type's direction; the inventory never says how many of
    // each relate, so no cardinality is sent (it stays "not stated").
    ops.push({
      op: "concept_relationship.create",
      id: newId(),
      ...source,
      ...target,
      inventory: { type: rel.type, source_id: rel.source_id, target_id: rel.target_id },
    });
  }
  return { ops, entityIds, contextIds };
}
