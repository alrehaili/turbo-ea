import { describe, expect, it } from "vitest";
import { dmContent } from "@/test/fixtures/dataModel";
import type { DmEntityLink, DmTrace } from "@/types";
import { linkSpecFor, outgoingLinks, rankLinkCandidates } from "./crossModelLinks";

const trace = (entity_id: string, card_id: string, name = card_id): DmTrace => ({
  id: `${entity_id}-${card_id}`,
  entity_id,
  card_id,
  mapping_kind: "realizes_concept",
  rationale: null,
  card: { id: card_id, type: "DataObject", name },
});
const link = (id: string, entity_id: string, to_model_id: string, to_entity_id: string, name: string): DmEntityLink => ({
  id,
  entity_id,
  to_model_id,
  to_entity_id,
  kind: "refines",
  to_revision_number: null,
  to_entity_name: name,
});

describe("linkSpecFor (assessment F04)", () => {
  it("mirrors semantic.LINK_KINDS: logical refines conceptual, physical implements logical, or a concept directly", () => {
    expect(linkSpecFor("logical")).toEqual({ kind: "refines", targetKinds: ["conceptual"] });
    expect(linkSpecFor("physical")).toEqual({ kind: "implements", targetKinds: ["logical", "conceptual"] });
  });

  it("offers no authoring from a conceptual model, which is a link target only", () => {
    expect(linkSpecFor("conceptual")).toBeNull();
    expect(linkSpecFor("anything")).toBeNull();
  });
});

describe("outgoingLinks", () => {
  it("keeps this entity's links only, ordered by target name", () => {
    const content = dmContent({
      links: [
        link("l2", "cust", "m", "z", "Zeta"),
        link("l1", "cust", "m", "a", "Alpha"),
        link("l3", "ord", "m", "a", "Alpha"),
      ],
    });
    expect(outgoingLinks(content, "cust").map((l) => l.id)).toEqual(["l1", "l2"]);
    expect(outgoingLinks(dmContent(), "cust")).toEqual([]);
  });
});

describe("rankLinkCandidates", () => {
  const target = {
    entities: [
      { id: "t-b", name: "Beta", definition: null },
      { id: "t-emp", name: "Employee Data", definition: null },
      { id: "t-a", name: "Alpha", definition: null },
    ],
    traces: [trace("t-emp", "card-emp"), trace("t-a", "card-other")],
  };

  it("puts entities sharing an inventory card first, as a hint, then by name", () => {
    const source = dmContent({ traces: [trace("cust", "card-emp", "Employee Data")] });
    const ranked = rankLinkCandidates(source, "cust", target, "tm");
    expect(ranked.map((c) => c.entity.id)).toEqual(["t-emp", "t-a", "t-b"]);
    expect(ranked[0].sharedCardIds).toEqual(["card-emp"]);
    expect(ranked[1].sharedCardIds).toEqual([]);
  });

  it("ignores another entity's traces and leaves out entities already linked in that model", () => {
    const source = dmContent({
      traces: [trace("ord", "card-emp")],
      links: [link("l", "cust", "tm", "t-a", "Alpha"), link("x", "cust", "other", "t-b", "Beta")],
    });
    const ranked = rankLinkCandidates(source, "cust", target, "tm");
    expect(ranked.map((c) => c.entity.id)).toEqual(["t-b", "t-emp"]);
    expect(ranked.every((c) => c.sharedCardIds.length === 0)).toBe(true);
  });
});
