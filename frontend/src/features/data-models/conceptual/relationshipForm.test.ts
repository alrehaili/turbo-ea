import { describe, expect, it } from "vitest";
import type { DmConceptRelationship, DmContent } from "@/types";
import { emptyForm, formFromRelationship, formProblems, relationshipOps } from "./relationshipForm";

const content = {
  entities: [
    { id: "a", name: "Supplier" },
    { id: "b", name: "Contract" },
  ],
  context_refs: [{ id: "p", card_id: "process" }],
} as DmContent;
describe("conceptual relationship form", () => {
  it("keeps unstated cardinalities null and never creates ERD fields", () => {
    const form = { ...emptyForm("entity:a", "entity:b"), name: " is party to " };
    expect(formProblems(form, content)).toEqual([]);
    expect(relationshipOps(form, null, () => "r")).toEqual([
      {
        op: "concept_relationship.create",
        id: "r",
        name: "is party to",
        reverse_name: null,
        source_entity_id: "a",
        source_context_id: null,
        target_entity_id: "b",
        target_context_id: null,
        directed: true,
        relation_type: null,
        source_cardinality: null,
        target_cardinality: null,
        definition: null,
      },
    ]);
  });
  it("does not carry concept cardinalities onto a context endpoint", () => {
    const form = { ...emptyForm("entity:a", "context:p"), name: "supports", sourceCardinality: "1" as const };
    expect(relationshipOps(form, null, () => "r")[0]).toMatchObject({
      source_cardinality: null,
      target_cardinality: null,
    });
  });
  it("validates endpoints, names and limits", () => {
    expect(formProblems(emptyForm(), content)).toEqual(["source", "target", "name"]);
    expect(
      formProblems(
        { ...emptyForm("entity:a", "entity:b"), name: "x".repeat(201), reverseName: "x".repeat(201) },
        content,
      ),
    ).toEqual(["nameLength", "reverseNameLength"]);
  });
  it("sends only changes and protects inventory endpoints", () => {
    const existing = {
      id: "r",
      origin: "inventory",
      name: "uses",
      source_entity_id: "a",
      source_context_id: null,
      target_entity_id: "b",
      target_context_id: null,
      reverse_name: null,
      directed: true,
      relation_type: null,
      source_cardinality: null,
      target_cardinality: null,
      definition: null,
    } as DmConceptRelationship;
    const form = formFromRelationship(existing);
    expect(relationshipOps(form, existing, () => "unused")).toEqual([]);
    expect(relationshipOps({ ...form, name: "needs", source: "context:p" }, existing, () => "unused")).toEqual([
      { op: "concept_relationship.update", id: "r", name: "needs" },
    ]);
  });
});
