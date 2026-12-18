import { describe, expect, it } from "vitest";
import type { DmConceptRelationship, DmContent, DmRoles, RelationType } from "@/types";
import { relationTypeCompatible, emptyForm, formFromRelationship, formProblems, relationshipOps } from "./relationshipForm";

const content = {
  entities: [
    { id: "a", name: "Supplier" },
    { id: "b", name: "Contract" },
  ],
  context_refs: [{ id: "p", card_id: "process" }],
} as DmContent;
describe("conceptual relationship form", () => {
  it("matches eligible ordered types using draft roles, multiple traces and captured context labels", () => {
    const roles = { concept_types: ["DataObject"], eligible_relation_types: ["a", "b"] } as DmRoles;
    const type = { key: "a", source_type_key: "Application", target_type_key: "DataObject" } as RelationType;
    const linked = { ...content, traces: [{ entity_id: "a", card_id: "app", mapping_kind: "realizes_concept", card: { type: "Application" } }, { entity_id: "a", card_id: "data", mapping_kind: "realizes_concept", card: { type: "DataObject" } }], card_labels: { process: { name: "P", type: "Application" } } } as unknown as DmContent;
    expect(relationTypeCompatible(emptyForm("entity:a", "entity:b"), linked, roles, type)).toBe(true);
    expect(relationTypeCompatible(emptyForm("entity:b", "entity:a"), linked, roles, type)).toBe(false);
    expect(relationTypeCompatible(emptyForm("context:p", "entity:b"), linked, roles, type)).toBe(true);
    expect(relationTypeCompatible(emptyForm("entity:a", "entity:b"), linked, roles, { ...type, key: "not-eligible" })).toBe(false);
    expect(relationTypeCompatible(emptyForm("entity:missing", "entity:b"), linked, roles, type)).toBe(false);
  });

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
