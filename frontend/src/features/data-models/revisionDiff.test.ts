import { describe, expect, it } from "vitest";
import { dmContent, dmView } from "@/test/fixtures/dataModel";
import { groupRevisionChanges, revisionDiff } from "./revisionDiff";

describe("revision comparison", () => {
  it("ignores collection order, edit tokens, computed descriptions and live labels", () => {
    const a = dmContent();
    const b = dmContent({ revision: 20, entities: [...a.entities].reverse(), attributes: [...a.attributes].reverse(), descriptions: { rel: "new wording" }, live_card_labels: { c: { name: "New label", status: "ACTIVE" } } });
    expect(revisionDiff(a, b)).toEqual([]);
  });
  it("matches renames by stable id and distinguishes additions from removals", () => {
    const b = dmContent();
    b.entities = [{ ...b.entities[0], name: "Customers" }, { id: "new", name: "Invoice", definition: null }];
    expect(revisionDiff(dmContent(), b)).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "cust", status: "changed", fields: [{ path: "name", before: "Customer", after: "Customers" }] }),
      expect.objectContaining({ id: "ord", status: "removed" }), expect.objectContaining({ id: "new", status: "added" }),
    ]));
  });
  it("reports native types, nullability and nested physical properties", () => {
    const a = dmContent({ kind: "physical" }); const b = structuredClone(a);
    a.attributes[0].physical = { precision: 10, scale: 2 };
    b.attributes[0].physical = { precision: 12, scale: 2 };
    b.attributes[0].native_type = "DECIMAL(12,2)"; b.attributes[0].nullable = true;
    const diff = revisionDiff(a, b);
    expect(diff).toHaveLength(1);
    expect(diff[0].name).toBe("Customer / email");
    expect(diff[0].fields.map((f) => f.path)).toEqual(["native_type", "nullable", "physical.precision"]);
  });
  it("retains key column order and foreign key mapping changes", () => {
    const a = dmContent(); const b = structuredClone(a);
    b.keys[2].members.reverse(); b.relationships[0].fk[0].parent_attribute_id = "c-email";
    expect(revisionDiff(a, b).map((d) => d.collection)).toEqual(["keys", "relationships"]);
  });
  it("separates saved view changes and ignores view counters", () => {
    const a = dmView({ ord: { x: 0, y: 0, collapsed: false } });
    const b = { ...a, view_revision: 8 };
    expect(revisionDiff(dmContent(), dmContent(), [a], [b])).toEqual([]);
    b.elements = { ord: { x: 80, y: 0, collapsed: false } };
    expect(revisionDiff(dmContent(), dmContent(), [a], [b])[0]).toMatchObject({ collection: "views", fields: [{ path: "elements.ord.x", before: 0, after: 80 }] });
  });
  it("ignores live linked-model labels and missing-card decorations", () => {
    const a = dmContent({ context_refs: [{ id: "ctx", card_id: "card", role: "context", ordinal: 1, card_missing: true }], links: [{ id: "link", entity_id: "ord", to_model_id: "m2", to_entity_id: "e2", kind: "refines", to_revision_number: null, to_model: { id: "m2", name: "Old name", kind: "conceptual" } }] });
    const b = structuredClone(a); delete b.context_refs![0].card_missing;
    b.context_refs![0].card = { id: "card", name: "Current name", type: "Application", status: "ACTIVE" };
    b.links![0].to_model!.name = "New name";
    expect(revisionDiff(a, b)).toEqual([]);
  });

  it("does not mistake inventory decorations for changes to conceptual model links", () => {
    const a = dmContent({ traces: [{ id: "t", entity_id: "cust", card_id: "card", mapping_kind: "realizes_concept", rationale: null, card: { id: "card", name: "Old", type: "DataObject" } }] });
    const b = structuredClone(a); b.traces[0].card!.name = "Live label";
    expect(revisionDiff(a, b)).toEqual([]);
    b.traces[0].rationale = "Reviewed";
    expect(revisionDiff(a, b)[0].fields).toEqual([{ path: "rationale", before: null, after: "Reviewed" }]);
  });
});

describe("grouped revision changes", () => {
  it("keeps table, column, key and inventory changes together while excluding layouts", () => {
    const before = dmContent(); const after = structuredClone(before);
    before.entities = before.entities.filter((e) => e.id !== "ord");
    before.attributes = before.attributes.filter((e) => e.entity_id !== "ord");
    before.keys = before.keys.filter((e) => e.entity_id !== "ord");
    after.traces = [{ id: "trace", entity_id: "ord", card_id: "c", mapping_kind: "realizes_concept", rationale: null }];
    const changes = revisionDiff(before, after, [], [dmView({})]);
    const groups = groupRevisionChanges(changes, before, after);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ id: "ord", name: "Order", status: "added" });
    expect(groups[0].changes.map((c) => c.collection)).toEqual(["entities", "attributes", "attributes", "keys", "traces"]);
    expect(groups.flatMap((g) => g.changes)).not.toContainEqual(expect.objectContaining({ collection: "views" }));
  });
  it("resolves deleted tables using the baseline and assigns each relationship once", () => {
    const before = dmContent(); const after = dmContent({ entities: [], attributes: [], keys: [], relationships: [] });
    const changes = revisionDiff(before, after);
    const groups = groupRevisionChanges(changes, before, after);
    expect(groups).toHaveLength(2);
    expect(groups.find((g) => g.id === "ord")).toMatchObject({ name: "Order", status: "removed" });
    expect(groups.find((g) => g.id === "ord")!.changes).toContainEqual(expect.objectContaining({ collection: "relationships" }));
    expect(groups.flatMap((g) => g.changes)).toHaveLength(changes.length);
  });
  it("keeps unowned conceptual context changes in a shared group", () => {
    const a = dmContent(); const b = dmContent({ context_refs: [{ id: "ctx", card_id: "c", role: "context", ordinal: 0 }] });
    expect(groupRevisionChanges(revisionDiff(a, b), a, b)[0]).toMatchObject({ id: "shared", changes: [expect.objectContaining({ collection: "context_refs" })] });
  });
});
