/**
 * What a sync would write to the inventory, worked out before anything is sent.
 *
 * The preview dialog shows this plan and the sync runs exactly the rows the
 * user confirmed. A row that the active metamodel or the user's permissions do
 * not allow is `blocked`: it is shown with its reason and never sent. The
 * server applies its own rules as well; this only says so beforehand.
 */
import type { RelationType } from "@/types";
import type {
  PendingParentChange,
  RemovedRelationTombstone,
  ScannedPendingFS,
  ScannedPendingRel,
} from "./drawio-shapes";

export type SyncItemKind = "createCard" | "createRelation" | "deleteRelation" | "changeParent";

export type SyncBlockReason =
  | "noPermission"
  | "cardTypeUnavailable"
  | "nameMissing"
  | "relationTypeUnavailable"
  | "typesNotAllowed"
  | "endpointMissing"
  | "endpointNotSynced";

interface SyncItemBase {
  /** The cell on the canvas the row stands for. */
  cellId: string;
  blocked?: SyncBlockReason;
}

export type SyncItem = SyncItemBase &
  (
    | { kind: "createCard"; card: ScannedPendingFS }
    | { kind: "createRelation"; relation: ScannedPendingRel }
    | { kind: "deleteRelation"; removal: RemovedRelationTombstone }
    | { kind: "changeParent"; change: PendingParentChange }
  );

export interface SyncPlanInput {
  pendingCards: ScannedPendingFS[];
  pendingRels: ScannedPendingRel[];
  removals: RemovedRelationTombstone[];
  parentChanges: PendingParentChange[];
  /** Card type of every synced card on the canvas, by card id. */
  typeByCardId: ReadonlyMap<string, string>;
  /** Keys of the card types that are active (not hidden). */
  activeCardTypes: ReadonlySet<string>;
  relationTypes: RelationType[];
  /** `cardType` when the permission can be set per card type. */
  can: (permission: string, cardType?: string) => boolean;
}

/** A single row to preview, or everything when omitted. */
export interface SyncScope {
  kind: SyncItemKind;
  cellId: string;
}

/** The key a row is selected and reported by. */
export function syncItemKey(item: { kind: SyncItemKind; cellId: string }): string {
  return `${item.kind}:${item.cellId}`;
}

function cardBlock(card: ScannedPendingFS, input: SyncPlanInput): SyncBlockReason | undefined {
  if (!input.can("inventory.create", card.type)) return "noPermission";
  if (!input.activeCardTypes.has(card.type)) return "cardTypeUnavailable";
  if (!card.name.trim()) return "nameMissing";
  return undefined;
}

function relationBlock(
  rel: ScannedPendingRel,
  input: SyncPlanInput,
  creatable: ReadonlyMap<string, string>,
): SyncBlockReason | undefined {
  if (!input.can("relations.manage")) return "noPermission";
  if (!rel.sourceCardId || !rel.targetCardId) return "endpointMissing";
  const rt = input.relationTypes.find((x) => x.key === rel.relationType && !x.is_hidden);
  if (!rt) return "relationTypeUnavailable";
  const typeOf = (cardId: string) => input.typeByCardId.get(cardId) ?? creatable.get(cardId);
  const from = typeOf(rel.reversed ? rel.targetCardId : rel.sourceCardId);
  const to = typeOf(rel.reversed ? rel.sourceCardId : rel.targetCardId);
  // An end that is neither in the inventory nor created by this same sync.
  if (!from || !to) return "endpointNotSynced";
  if (from !== rt.source_type_key || to !== rt.target_type_key) return "typesNotAllowed";
  return undefined;
}

export function buildSyncPlan(input: SyncPlanInput, scope?: SyncScope): SyncItem[] {
  const inScope = (kind: SyncItemKind, cellId: string) =>
    !scope || (scope.kind === kind && scope.cellId === cellId);

  const cards: SyncItem[] = input.pendingCards
    .filter((c) => inScope("createCard", c.cellId))
    .map((card) => ({
      kind: "createCard",
      cellId: card.cellId,
      card,
      blocked: cardBlock(card, input),
    }));
  // The cards this sync creates: a relation to one of them can follow it.
  const creatable = new Map<string, string>();
  for (const item of cards) {
    if (item.kind === "createCard" && !item.blocked) {
      creatable.set(item.card.tempId, item.card.type);
    }
  }
  const mayRelate = input.can("relations.manage");
  return [
    ...cards,
    ...input.pendingRels
      .filter((r) => inScope("createRelation", r.edgeCellId))
      .map(
        (relation): SyncItem => ({
          kind: "createRelation",
          cellId: relation.edgeCellId,
          relation,
          blocked: relationBlock(relation, input, creatable),
        }),
      ),
    ...input.parentChanges
      .filter((p) => inScope("changeParent", p.cellId))
      .map((change): SyncItem => ({ kind: "changeParent", cellId: change.cellId, change })),
    ...input.removals
      .filter((r) => inScope("deleteRelation", r.edgeCellId))
      .map(
        (removal): SyncItem => ({
          kind: "deleteRelation",
          cellId: removal.edgeCellId,
          removal,
          blocked: mayRelate ? undefined : "noPermission",
        }),
      ),
  ];
}

/** The rows a confirmed sync sends. */
export function runnableItems(plan: SyncItem[]): SyncItem[] {
  return plan.filter((i) => !i.blocked);
}
