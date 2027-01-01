import { describe, expect, it } from "vitest";
import type { RelationType } from "@/types";
import { buildSyncPlan, runnableItems, syncItemKey, type SyncPlanInput } from "./syncPlan";

const card = (over = {}) => ({ cellId: "c1", tempId: "pending-1", type: "Application", name: "New", description: "", ...over });
const relation = (over = {}) => ({
  edgeCellId: "e1",
  relationType: "uses",
  relationLabel: "uses",
  sourceCardId: "app",
  targetCardId: "itc",
  sourceName: "CRM",
  targetName: "Server",
  reversed: false,
  ...over,
});
const input = (over: Record<string, unknown> = {}) =>
  ({
    pendingCards: [],
    pendingRels: [],
    removals: [],
    parentChanges: [],
    typeByCardId: new Map([
      ["app", "Application"],
      ["itc", "ITComponent"],
    ]),
    activeCardTypes: new Set(["Application", "ITComponent"]),
    relationTypes: [
      { key: "uses", source_type_key: "Application", target_type_key: "ITComponent" },
      { key: "old", source_type_key: "Application", target_type_key: "ITComponent", is_hidden: true },
    ] as RelationType[],
    can: () => true,
    ...over,
  }) as unknown as SyncPlanInput;
const blocks = (i: SyncPlanInput) => buildSyncPlan(i).map((x) => x.blocked);

describe("buildSyncPlan", () => {
  it.each([
    [{}, undefined],
    [{ type: "Retired" }, "cardTypeUnavailable"],
    [{ name: "  " }, "nameMissing"],
  ])("checks a new card %j", (over, reason) => {
    expect(blocks(input({ pendingCards: [card(over)] }))).toEqual([reason]);
  });

  it("asks for the create permission of that card type", () => {
    const can = (permission: string, type?: string) => !(permission === "inventory.create" && type === "Application");
    const plan = buildSyncPlan(
      input({ can, pendingCards: [card(), card({ cellId: "c2", type: "ITComponent" })] }),
    );
    expect(plan.map((x) => x.blocked)).toEqual(["noPermission", undefined]);
    expect(runnableItems(plan).map((x) => x.cellId)).toEqual(["c2"]);
  });

  it.each([
    [{}, undefined],
    // Drawn the other way round, so the type's source is the line's target.
    [{ sourceCardId: "itc", targetCardId: "app", reversed: true }, undefined],
    [{ sourceCardId: "itc", targetCardId: "app" }, "typesNotAllowed"],
    [{ reversed: true }, "typesNotAllowed"],
    [{ targetCardId: "app" }, "typesNotAllowed"],
    [{ relationType: "old" }, "relationTypeUnavailable"],
    [{ relationType: "gone" }, "relationTypeUnavailable"],
    [{ sourceCardId: "" }, "endpointMissing"],
    [{ targetCardId: "" }, "endpointMissing"],
    [{ sourceCardId: "pending-1" }, "endpointNotSynced"],
  ])("checks a new relation against the metamodel %j", (over, reason) => {
    expect(blocks(input({ pendingRels: [relation(over)] }))).toEqual([reason]);
  });

  it("accepts a relation to a card the same sync creates, unless that card is blocked", () => {
    const pendingRels = [relation({ sourceCardId: "pending-1" })];
    expect(blocks(input({ pendingRels, pendingCards: [card()] }))).toEqual([undefined, undefined]);
    expect(blocks(input({ pendingRels, pendingCards: [card({ name: "" })] }))).toEqual([
      "nameMissing",
      "endpointNotSynced",
    ]);
  });

  it("needs relations.manage to create or delete a relation", () => {
    const can = (permission: string) => permission !== "relations.manage";
    expect(blocks(input({ can, pendingRels: [relation()], removals: [{ edgeCellId: "e9" }] }))).toEqual([
      "noPermission",
      "noPermission",
    ]);
  });

  it("runs cards first and deletions last, or only the row asked for", () => {
    const all = input({
      pendingCards: [card()],
      pendingRels: [relation()],
      parentChanges: [{ cellId: "c5" }],
      removals: [{ edgeCellId: "e9" }],
    });
    expect(buildSyncPlan(all).map(syncItemKey)).toEqual([
      "createCard:c1",
      "createRelation:e1",
      "changeParent:c5",
      "deleteRelation:e9",
    ]);
    for (const [kind, cellId] of [
      ["createCard", "c1"],
      ["createRelation", "e1"],
      ["changeParent", "c5"],
      ["deleteRelation", "e9"],
    ] as const) {
      expect(buildSyncPlan(all, { kind, cellId }).map(syncItemKey)).toEqual([`${kind}:${cellId}`]);
    }
    expect(buildSyncPlan(all, { kind: "createCard", cellId: "other" })).toEqual([]);
  });
});
