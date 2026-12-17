import { describe, expect, it } from "vitest";
import { dmView } from "@/test/fixtures/dataModel";
import { layoutSummary } from "./layoutSummary";

describe("readable layout comparison", () => {
  it("distinguishes placing/removing objects from moving or collapsing them", () => {
    const before = dmView({ removed: { x: 0, y: 0, collapsed: false }, moved: { x: 1, y: 2, collapsed: false }, expanded: { x: 3, y: 4, collapsed: true } });
    const after = dmView({ added: { x: 10, y: 20, collapsed: true }, moved: { x: 11, y: 2, collapsed: true }, expanded: { x: 3, y: 4, collapsed: false } });
    expect(layoutSummary(before, after)).toEqual([
      { kind: "placed", entityId: "added" }, { kind: "expanded", entityId: "expanded" },
      { kind: "moved", entityId: "moved" }, { kind: "collapsed", entityId: "moved" },
      { kind: "unplaced", entityId: "removed" },
    ]);
  });
  it("reports view creation, removal and rename while ignoring revision counters", () => {
    const view = dmView({});
    expect(layoutSummary(undefined, view)).toEqual([{ kind: "viewAdded" }]);
    expect(layoutSummary(view, undefined)).toEqual([{ kind: "viewRemoved" }]);
    expect(layoutSummary(view, { ...view, name: "Detail" })).toEqual([{ kind: "viewRenamed" }]);
    expect(layoutSummary(view, { ...view, view_revision: 100 })).toEqual([]);
  });
  it("handles dotted ids directly without interpreting property paths", () => {
    expect(layoutSummary(dmView({}), dmView({ "schema.table": { x: 1, y: 2, collapsed: false } }))).toEqual([{ kind: "placed", entityId: "schema.table" }]);
  });
});
