/**
 * Cross-model refinement links (assessment F04).
 *
 * Mirrors ``semantic.LINK_KINDS`` on the server: a logical entity *refines* a
 * conceptual one, a physical entity *implements* a logical one, or a conceptual
 * one directly where there is no logical model. A conceptual
 * model is a link target only. The server validates every link again (level,
 * visibility, the entity existing in the draft or in the pinned revision); this
 * module only shapes what the dialog offers.
 */
import type { DmContent, DmEntity, DmEntityLink } from "@/types";

export type LinkKind = "refines" | "implements";

export interface LinkSpec {
  kind: LinkKind;
  /** The levels of model this kind may point to, the usual one first. */
  targetKinds: ("conceptual" | "logical")[];
}

const LINK_SPECS: Record<string, LinkSpec> = {
  logical: { kind: "refines", targetKinds: ["conceptual"] },
  physical: { kind: "implements", targetKinds: ["logical", "conceptual"] },
};

/** The link an entity of this model level may author, or null (conceptual). */
export function linkSpecFor(modelKind: string): LinkSpec | null {
  return LINK_SPECS[modelKind] ?? null;
}

/** This entity's own links, in a stable order. */
export function outgoingLinks(content: DmContent, entityId: string): DmEntityLink[] {
  return (content.links ?? [])
    .filter((lk) => lk.entity_id === entityId)
    .sort((a, b) => (a.to_entity_name ?? "").localeCompare(b.to_entity_name ?? "") || a.id.localeCompare(b.id));
}

export interface LinkCandidate {
  entity: DmEntity;
  /** Inventory cards both entities trace to: a hint only, never a link. */
  sharedCardIds: string[];
}

/**
 * The target model's entities, those tracing to an inventory card the source
 * entity also traces to listed first, then by name. Entities this source is
 * already linked to are left out.
 */
export function rankLinkCandidates(
  source: DmContent,
  sourceEntityId: string,
  target: Pick<DmContent, "entities" | "traces">,
  targetModelId: string,
): LinkCandidate[] {
  const sourceCards = new Set(
    (source.traces ?? []).filter((tr) => tr.entity_id === sourceEntityId).map((tr) => tr.card_id),
  );
  const already = new Set(
    outgoingLinks(source, sourceEntityId)
      .filter((lk) => lk.to_model_id === targetModelId)
      .map((lk) => lk.to_entity_id),
  );
  const cardsByEntity = new Map<string, Set<string>>();
  for (const tr of target.traces ?? []) {
    if (!sourceCards.has(tr.card_id)) continue;
    const set = cardsByEntity.get(tr.entity_id) ?? new Set<string>();
    set.add(tr.card_id);
    cardsByEntity.set(tr.entity_id, set);
  }
  return (target.entities ?? [])
    .filter((e) => !already.has(e.id))
    .map((entity) => ({ entity, sharedCardIds: [...(cardsByEntity.get(entity.id) ?? [])].sort() }))
    .sort(
      (a, b) =>
        Number(b.sharedCardIds.length > 0) - Number(a.sharedCardIds.length > 0) ||
        a.entity.name.localeCompare(b.entity.name),
    );
}
