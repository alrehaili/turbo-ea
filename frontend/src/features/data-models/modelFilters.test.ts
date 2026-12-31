import { describe, expect, it } from "vitest";
import type { DmModelSummary } from "@/types";
import { filterOptions, groupRelated, isFiltering, matches, NO_FILTERS, sourceSchema } from "./modelFilters";

const model = (id: string, over: Partial<DmModelSummary> = {}): DmModelSummary => ({
  id,
  name: id,
  kind: "logical",
  status: "draft",
  description: null,
  revision: 1,
  updated_at: null,
  access: "open",
  my_access: "edit",
  ...over,
});

const observed = model("Billing tables", {
  kind: "physical",
  status: "published",
  architecture_state: "observed",
  description: "Read nightly",
  source: { connection: "Demo catalog", service: "svc", database: "db", schema: "app", fetched_at: null } as DmModelSummary["source"],
  applications: [{ id: "app", name: "Portal" }] as DmModelSummary["applications"],
  domains: [{ id: "dom", name: "Finance" }] as DmModelSummary["domains"],
});

describe("matches", () => {
  it.each([
    [{ search: " bill " }, true],
    [{ search: "nightly" }, true],
    [{ search: "orders" }, false],
    [{ kind: "physical" }, true],
    [{ kind: "logical" }, false],
    [{ status: "published" }, true],
    [{ status: "draft" }, false],
    [{ state: "observed" }, true],
    [{ state: "none" }, false],
    [{ source: "Demo catalog" }, true],
    [{ source: "Other" }, false],
    [{ application: "app" }, true],
    [{ application: "x" }, false],
    [{ domain: "dom" }, true],
    [{ domain: "x" }, false],
  ] as const)("%o is %s", (over, expected) => {
    expect(matches(observed, { ...NO_FILTERS, ...over })).toBe(expected);
  });

  it("a model without a stated architecture state is in the 'none' state", () => {
    expect(matches(model("a"), { ...NO_FILTERS, state: "none" })).toBe(true);
  });
});

it("a blank search is not a filter", () => {
  expect(isFiltering(NO_FILTERS)).toBe(false);
  expect(isFiltering({ ...NO_FILTERS, search: "  " })).toBe(false);
  expect(isFiltering({ ...NO_FILTERS, domain: "d" })).toBe(true);
});

it("offers only the values the models carry, each once", () => {
  expect(filterOptions([observed, { ...observed, id: "again" }, model("a")])).toEqual({
    states: ["observed", "none"],
    sources: ["Demo catalog"],
    applications: [{ id: "app", name: "Portal" }],
    domains: [{ id: "dom", name: "Finance" }],
  });
});

describe("groupRelated", () => {
  it("follows links through a middle model, most conceptual first, and leaves the rest apart", () => {
    const models = [
      model("table", { kind: "physical", linked_model_ids: ["entity"] }),
      model("alone"),
      model("entity", { linked_model_ids: ["table", "concept"] }),
      model("concept", { kind: "conceptual", linked_model_ids: ["entity"] }),
    ];
    const { related, others } = groupRelated(models);
    expect(related.map((g) => g.map((m) => m.id))).toEqual([["concept", "entity", "table"]]);
    expect(others.map((m) => m.id)).toEqual(["alone"]);
  });

  it("does not invent a group from a link to a model that is not shown", () => {
    const { related, others } = groupRelated([model("a", { linked_model_ids: ["filtered-out"] })]);
    expect(related).toEqual([]);
    expect(others).toHaveLength(1);
  });
});

it("names the schema a model was read from", () => {
  expect(sourceSchema(observed.source)).toBe("db · app");
  expect(sourceSchema(null)).toBe("");
});
