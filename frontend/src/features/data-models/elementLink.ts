/** Links straight to one element of a data model, and what the designer reads from them. */

export const ENTITY_PARAM = "entity";

/** The element in the working draft, or the published revision a link is pinned to. */
export function elementPath(modelId: string, entityId: string, revision?: number | null): string {
  return revision ? `/data-models/${modelId}/revisions/${revision}` : `/data-models/${modelId}?${ENTITY_PARAM}=${entityId}`;
}
