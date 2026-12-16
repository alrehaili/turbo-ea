import { describe, expect, it } from "vitest";
import type { DmContent, DmDiscovery, DmDiscoveryCard, DmDiscoveryRelation } from "@/types";
import {
  buildDiscoveryOps,
  cardAddable,
  cardsInModel,
  entityByCard,
  initialChoices,
  nameProblems,
  relationBlock,
  type DiscoveryChoices,
} from "./discoveryOps";

const card = (id: string, role: DmDiscoveryCard["role"], extra: Partial<DmDiscoveryCard> = {}): DmDiscoveryCard => ({
  id,
  type: role === "concept" ? "DataObject" : role === "domain" ? "DataDomain" : "BusinessProcess",
  name: id.toUpperCase(),
  description: null,
  role,
  in_model: false,
  ...extra,
});

const rel = (
  relation_id: string,
  source_id: string,
  target_id: string,
  extra: Partial<DmDiscoveryRelation> = {},
): DmDiscoveryRelation => ({
  relation_id,
  type: "relX",
  source_id,
  target_id,
  label: "uses",
  reverse_label: "is used by",
  kind: "concept-concept",
  already_in_model: false,
  ...extra,
});

const content = (over: Partial<DmContent> = {}): DmContent => ({
  schema_version: 1,
  kind: "conceptual",
  revision: 3,
  entities: [{ id: "e-old", name: "Existing", definition: null }],
  attributes: [],
  keys: [],
  relationships: [],
  traces: [{ id: "t1", entity_id: "e-old", card_id: "old", mapping_kind: "realizes_concept", rationale: null }],
  descriptions: {},
  ...over,
});

const ids = () => {
  let n = 0;
  return () => `id${++n}`;
};

describe("entityByCard", () => {
  it("maps each concept card to the first entity traced to it", () => {
    const map = entityByCard(
      content({
        traces: [
          { id: "a", entity_id: "e1", card_id: "c", mapping_kind: "realizes_concept", rationale: null },
          { id: "b", entity_id: "e2", card_id: "c", mapping_kind: "realizes_concept", rationale: null },
          { id: "d", entity_id: "e3", card_id: "x", mapping_kind: "derived_from", rationale: null },
        ],
      }),
    );
    expect([...map]).toEqual([["c", "e1"]]);
  });
});

describe("cardsInModel", () => {
  it("maps concept cards to their entity and context cards to their reference, the concept first", () => {
    const map = cardsInModel(
      content({
        context_refs: [
          { id: "c1", card_id: "p", role: "context", ordinal: 0 },
          { id: "c2", card_id: "old", role: "context", ordinal: 1 },
        ],
      }),
    );
    expect(map.get("p")).toBe("c1");
    expect(map.get("old")).toBe("e-old");
    expect(map.size).toBe(2);
  });
});

describe("initialChoices", () => {
  it("includes what can be added and every relation that does not reach a domain", () => {
    const choices = initialChoices({
      cards: [card("a", "concept"), card("old", "concept", { in_model: true }), card("d", "domain"), card("p", "context")],
      relations: [
        rel("r1", "a", "old"),
        rel("r2", "p", "a", { kind: "concept-context" }),
        rel("r3", "a", "old", { already_in_model: true }),
        rel("r4", "a", "d", { kind: "concept-domain" }),
      ],
      truncated: false,
    });
    expect(choices.cards.map((c) => c.include)).toEqual([true, false, false, true]);
    expect(choices.cards[0].name).toBe("A");
    expect(choices.relations.map((r) => r.include)).toEqual([true, true, false, false]);
  });
});

describe("cardAddable", () => {
  it("refuses cards already in the model and domain cards", () => {
    expect(cardAddable(card("a", "concept"))).toBe(true);
    expect(cardAddable(card("p", "context"))).toBe(true);
    expect(cardAddable(card("a", "concept", { in_model: true }))).toBe(false);
    expect(cardAddable(card("d", "domain"))).toBe(false);
  });
});

describe("relationBlock", () => {
  const discovery: DmDiscovery = {
    cards: [card("a", "concept"), card("b", "concept")],
    relations: [],
    truncated: false,
  };
  const existing = new Map([["old", "e-old"]]);

  it("allows a relation whose ends are kept or already in the model", () => {
    const choices = initialChoices(discovery);
    expect(relationBlock(rel("r", "a", "b"), choices, existing)).toBeNull();
    expect(relationBlock(rel("r", "old", "a"), choices, existing)).toBeNull();
  });

  it("names why a relation cannot be added", () => {
    const choices = initialChoices(discovery);
    expect(relationBlock(rel("r", "a", "b", { already_in_model: true }), choices, existing)).toBe("already");
    expect(relationBlock(rel("r", "a", "d", { kind: "concept-domain" }), choices, existing)).toBe("domain_end");
    expect(relationBlock(rel("r", "old", "a", { kind: "concept-context" }), choices, existing)).toBeNull();
    choices.cards[1].include = false;
    expect(relationBlock(rel("r", "a", "b"), choices, existing)).toBe("end_excluded");
    expect(relationBlock(rel("r", "a", "ghost"), choices, existing)).toBe("end_excluded");
  });
});

describe("nameProblems", () => {
  it("flags empty names, clashes with the model and clashes between kept concepts", () => {
    const choices: DiscoveryChoices = initialChoices({
      cards: [
        card("a", "concept", { name: "Customer" }),
        card("b", "concept", { name: " customer " }),
        card("c", "concept", { name: "existing" }),
        card("d", "concept", { name: "Fine" }),
        card("p", "context", { name: "Existing" }),
      ],
      relations: [],
      truncated: false,
    });
    expect([...nameProblems(choices, ["Existing"])].sort()).toEqual(["a", "b", "c"]);
    choices.cards[3].name = "  ";
    choices.cards[1].include = false;
    expect([...nameProblems(choices, ["Existing"])].sort()).toEqual(["c", "d"]);
  });
});

describe("buildDiscoveryOps", () => {
  it("builds one command: concepts with traces, context cards, their relations", () => {
    const choices = initialChoices({
      cards: [
        card("a", "concept", { description: "  A thing  " }),
        card("old", "concept", { in_model: true }),
        card("p", "context"),
        card("d", "domain"),
      ],
      relations: [
        rel("r1", "old", "a", { type: "relY" }),
        rel("r2", "p", "a", { kind: "concept-context" }),
      ],
      truncated: false,
    });
    choices.cards[0].name = "  Customer ";
    const plan = buildDiscoveryOps(
      choices,
      content({ context_refs: [{ id: "c0", card_id: "z", role: "context", ordinal: 4 }] }),
      ids(),
    );
    expect(plan.entityIds).toEqual(["id1"]);
    expect(plan.contextIds).toEqual(["id3"]);
    expect(plan.ops).toEqual([
      { op: "entity.create", id: "id1", name: "Customer", definition: "A thing" },
      { op: "trace.create", id: "id2", entity_id: "id1", card_id: "a", mapping_kind: "realizes_concept" },
      { op: "context.create", id: "id3", card_id: "p", role: "context", ordinal: 5 },
      // Only the ends and the relation: the server stamps type, names and
      // provenance, and no cardinality is sent (it stays "not stated").
      {
        op: "concept_relationship.create",
        id: "id4",
        source_entity_id: "e-old",
        target_entity_id: "id1",
        inventory: { type: "relY", source_id: "old", target_id: "a" },
      },
      {
        op: "concept_relationship.create",
        id: "id5",
        source_context_id: "id3",
        target_entity_id: "id1",
        inventory: { type: "relX", source_id: "p", target_id: "a" },
      },
    ]);
  });

  it("joins two context cards, one already in the model, and skips a domain relation", () => {
    const choices = initialChoices({
      cards: [card("p", "context"), card("d", "domain")],
      relations: [
        rel("r1", "z", "p", { kind: "context-context" }),
        rel("r2", "p", "d", { kind: "domain-context" }),
      ],
      truncated: false,
    });
    const plan = buildDiscoveryOps(
      choices,
      content({ context_refs: [{ id: "c0", card_id: "z", role: "context", ordinal: 0 }] }),
      ids(),
    );
    expect(plan.ops.filter((o) => o.op === "concept_relationship.create")).toEqual([
      {
        op: "concept_relationship.create",
        id: "id2",
        source_context_id: "c0",
        target_context_id: "id1",
        inventory: { type: "relX", source_id: "z", target_id: "p" },
      },
    ]);
  });

  it("drops excluded cards, the relations that need them and excluded relations", () => {
    const choices = initialChoices({
      cards: [card("a", "concept"), card("b", "concept"), card("c", "concept")],
      relations: [rel("r1", "a", "b"), rel("r2", "b", "c"), rel("r3", "a", "c", { reverse_label: null })],
      truncated: false,
    });
    choices.cards[1].include = false;
    choices.relations[2].include = true;
    const plan = buildDiscoveryOps(choices, content({ traces: [] }), ids());
    const relOps = plan.ops.filter((o) => o.op === "concept_relationship.create");
    expect(relOps).toHaveLength(1);
    expect(relOps[0]).toMatchObject({ source_entity_id: "id1", target_entity_id: "id3" });
    choices.relations[2].include = false;
    expect(buildDiscoveryOps(choices, content({ traces: [] }), ids()).ops.map((o) => o.op)).toEqual([
      "entity.create",
      "trace.create",
      "entity.create",
      "trace.create",
    ]);
  });

  it("keeps two relation types on one pair as two relationships, each in its own direction", () => {
    const choices = initialChoices({
      cards: [card("a", "concept"), card("b", "concept")],
      relations: [rel("r1", "a", "b", { type: "relAB" }), rel("r2", "b", "a", { type: "relBA" })],
      truncated: false,
    });
    const plan = buildDiscoveryOps(choices, content({ traces: [] }), ids());
    const relOps = plan.ops.filter((o) => o.op === "concept_relationship.create");
    expect(relOps.map((o) => [o.source_entity_id, o.target_entity_id, (o.inventory as { type: string }).type])).toEqual([
      ["id1", "id3", "relAB"],
      ["id3", "id1", "relBA"],
    ]);
  });

  it("starts context ordinals at zero and writes no definition for a blank description", () => {
    const choices = initialChoices({
      cards: [card("a", "concept", { description: "   " }), card("p", "context"), card("q", "context")],
      relations: [],
      truncated: false,
    });
    const plan = buildDiscoveryOps(choices, content({ traces: [] }));
    expect(plan.ops[0]).toMatchObject({ definition: null });
    expect(plan.ops.filter((o) => o.op === "context.create").map((o) => o.ordinal)).toEqual([0, 1]);
    expect(new Set(plan.ops.map((o) => o.id)).size).toBe(plan.ops.length);
  });

  it("adds nothing for a domain card even when its choice is forced on", () => {
    const choices = initialChoices({ cards: [card("d", "domain")], relations: [], truncated: false });
    choices.cards[0].include = true;
    expect(buildDiscoveryOps(choices, content()).ops).toEqual([]);
  });
});
