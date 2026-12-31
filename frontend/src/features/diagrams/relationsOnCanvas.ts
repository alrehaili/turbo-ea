/**
 * Which inventory relations can be drawn between cards that are already on the
 * canvas — reading only: a line drawn from here stands for a relation that
 * exists, so nothing about it is ever sent back to the inventory.
 */
import { api } from "@/api/client";
import { CARD_IDS_CHUNK } from "@/api/cardsByIds";
import { relationsInEffect } from "./expandChildren";
import type { Relation } from "@/types";

export interface RelationTypeGroup {
  type: string;
  relations: Relation[];
}

/** Every relation that has one of these cards at an end, each once. */
export async function fetchRelationsOfCards(
  cardIds: string[],
  signal?: AbortSignal,
): Promise<Map<string, Relation>> {
  const chunks: string[][] = [];
  for (let i = 0; i < cardIds.length; i += CARD_IDS_CHUNK) {
    chunks.push(cardIds.slice(i, i + CARD_IDS_CHUNK));
  }
  const lists = await Promise.all(
    chunks.map((chunk) =>
      api.get<Relation[]>(`/relations?card_ids=${encodeURIComponent(chunk.join(","))}`, { signal }),
    ),
  );
  return new Map(lists.flat().map((r) => [r.id, r]));
}

/**
 * The relations in effect today whose two ends are both on the canvas and that
 * have no line yet. `touching` narrows them to relations with at least one of
 * those cards at an end (the cards just added).
 */
export function drawableRelations(
  relations: Relation[],
  canvasCardIds: ReadonlySet<string>,
  drawnRelationIds: ReadonlySet<string>,
  touching?: ReadonlySet<string>,
): Relation[] {
  const seen = new Set<string>();
  return relationsInEffect(relations).filter((r) => {
    if (seen.has(r.id) || drawnRelationIds.has(r.id)) return false;
    // A line from a card to itself has nowhere to go.
    if (r.source_id === r.target_id) return false;
    if (!canvasCardIds.has(r.source_id) || !canvasCardIds.has(r.target_id)) return false;
    if (touching && !touching.has(r.source_id) && !touching.has(r.target_id)) return false;
    seen.add(r.id);
    return true;
  });
}

/** One entry per relation type, largest first. */
export function groupByRelationType(relations: Relation[]): RelationTypeGroup[] {
  const groups = new Map<string, Relation[]>();
  for (const r of relations) {
    const list = groups.get(r.type);
    if (list) list.push(r);
    else groups.set(r.type, [r]);
  }
  return Array.from(groups, ([type, list]) => ({ type, relations: list })).sort(
    (a, b) => b.relations.length - a.relations.length,
  );
}

/**
 * The same relations by the pair of cards they join, whichever way each runs:
 * two lines between one pair are drawn side by side, never on top of each other.
 */
export function groupByCardPair(relations: Relation[]): Relation[][] {
  const pairs = new Map<string, Relation[]>();
  for (const r of relations) {
    const key = [r.source_id, r.target_id].sort().join("|");
    const list = pairs.get(key);
    if (list) list.push(r);
    else pairs.set(key, [r]);
  }
  return Array.from(pairs.values());
}
