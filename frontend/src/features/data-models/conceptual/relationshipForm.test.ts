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

  it("leaves an end whose card type the reader cannot see to the server", () => {
    const roles = { concept_types: ["DataObject"], eligible_relation_types: ["a"] } as DmRoles;
    const type = { key: "a", source_type_key: "Application", target_type_key: "DataObject" } as RelationType;
    const hidden = { ...content, traces: [{ entity_id: "a", card_id: "secret", mapping_kind: "realizes_concept", card: null }] } as unknown as DmContent;
    // Neither the trace nor the context ref says its type: neither rules the type out.
    expect(relationTypeCompatible(emptyForm("entity:a", "entity:b"), hidden, roles, type)).toBe(true);
    expect(relationTypeCompatible(emptyForm("context:p", "entity:b"), hidden, roles, type)).toBe(true);
    // A known type that does not fit still rules it out.
    const known = { ...hidden, card_labels: { secret: { name: "S", type: "Process" }, process: { name: "P", type: "Process" } } } as unknown as DmContent;
    expect(relationTypeCompatible(emptyForm("entity:a", "entity:b"), known, roles, type)).toBe(false);
    expect(relationTypeCompatible(emptyForm("context:p", "entity:b"), known, roles, type)).toBe(false);
  });

  it("checks each end against its own side of the type and ignores traces that do not realise the concept", () => {
    const roles = { concept_types: ["DataObject"], eligible_relation_types: ["a"] } as DmRoles;
    const type = { key: "a", source_type_key: "DataObject", target_type_key: "Process" } as RelationType;
    const model = {
      ...content,
      context_refs: [
        { id: "p", card_id: "process", card: { type: "Process" } },
        { id: "q", card_id: "labelled" },
      ],
      card_labels: { labelled: { name: "L", type: "Process" }, process: { name: "P", type: "Application" } },
      traces: [
        { entity_id: "b", card_id: "other", mapping_kind: "describes", card: { type: "Application" } },
        { entity_id: "a", card_id: "labelled-trace", mapping_kind: "realizes_concept" },
      ],
    } as unknown as DmContent;
    const withLabels = { ...model, card_labels: { ...model.card_labels, "labelled-trace": { name: "T", type: "DataObject" } } } as unknown as DmContent;
    // The card itself wins over a captured label that disagrees.
    expect(relationTypeCompatible(emptyForm("entity:b", "context:p"), model, roles, type)).toBe(true);
    // A context ref with no card falls back to its captured label.
    expect(relationTypeCompatible(emptyForm("entity:b", "context:q"), model, roles, type)).toBe(true);
    // A trace of another kind does not tie the draft concept "b" to Application.
    expect(relationTypeCompatible(emptyForm("entity:b", "context:p"), model, roles, { ...type, source_type_key: "Application" })).toBe(false);
    // A trace without its card takes its type from the label.
    expect(relationTypeCompatible(emptyForm("entity:a", "context:p"), withLabels, roles, type)).toBe(true);
    expect(relationTypeCompatible(emptyForm("entity:a", "context:p"), { ...withLabels, card_labels: { ...withLabels.card_labels, "labelled-trace": { name: "T", type: "Process" } } } as unknown as DmContent, roles, type)).toBe(false);
    // The target is checked against the target type, not the source type.
    expect(relationTypeCompatible(emptyForm("entity:b", "entity:b"), model, roles, type)).toBe(false);
    // An end that names a missing context ref or no id at all never fits.
    expect(relationTypeCompatible(emptyForm("entity:b", "context:gone"), model, roles, type)).toBe(false);
    expect(relationTypeCompatible(emptyForm("entity:", "context:p"), model, roles, type)).toBe(false);
    expect(relationTypeCompatible(emptyForm("entity:b", "context:p"), { ...model, context_refs: undefined } as unknown as DmContent, roles, type)).toBe(false);
    // A draft concept fits only a concept-role type.
    expect(relationTypeCompatible(emptyForm("entity:b", "context:p"), model, { ...roles, concept_types: ["Other"] }, type)).toBe(false);
    expect(relationTypeCompatible(emptyForm("entity:b", "context:p"), { ...model, traces: undefined, card_labels: undefined } as unknown as DmContent, roles, type)).toBe(true);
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
