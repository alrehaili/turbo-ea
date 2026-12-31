import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => ({ api: { get: vi.fn() } }));

import { api } from "@/api/client";
import { CARD_IDS_CHUNK } from "@/api/cardsByIds";
import type { Relation } from "@/types";
import {
  drawableRelations,
  fetchRelationsOfCards,
  groupByCardPair,
  groupByRelationType,
} from "./relationsOnCanvas";

const rel = (id: string, source_id: string, target_id: string, extra: Partial<Relation> = {}) =>
  ({ id, type: "rel", source_id, target_id, ...extra }) as Relation;
const ids = (list: Relation[]) => list.map((r) => r.id);

beforeEach(() => vi.mocked(api.get).mockReset());

describe("fetchRelationsOfCards", () => {
  it("asks in chunks and keeps a relation found twice once", async () => {
    vi.mocked(api.get).mockResolvedValue([rel("r1", "a", "b")] as never);
    const cards = Array.from({ length: CARD_IDS_CHUNK + 1 }, (_, i) => `c${i}`);
    const found = await fetchRelationsOfCards(cards);
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(vi.mocked(api.get).mock.calls[1][0]).toBe(`/relations?card_ids=c${CARD_IDS_CHUNK}`);
    expect([...found.keys()]).toEqual(["r1"]);
  });

  it("asks nothing for no cards", async () => {
    expect((await fetchRelationsOfCards([])).size).toBe(0);
    expect(api.get).not.toHaveBeenCalled();
  });
});

describe("drawableRelations", () => {
  const canvas = new Set(["a", "b", "c"]);

  it("keeps relations with both ends on the canvas and no line yet, each once", () => {
    const list = [
      rel("new", "a", "b"),
      rel("new", "a", "b"),
      rel("drawn", "b", "c"),
      rel("no-target", "a", "x"),
      rel("no-source", "x", "a"),
      rel("self", "a", "a"),
    ];
    expect(ids(drawableRelations(list, canvas, new Set(["drawn"])))).toEqual(["new"]);
  });

  it("leaves out a relation that is not in effect today", () => {
    const later = rel("later", "a", "b", { lifecycle: { active: "2999-01-01" } } as Partial<Relation>);
    expect(drawableRelations([later], canvas, new Set())).toEqual([]);
  });

  it("narrows to the given cards, at either end", () => {
    const list = [rel("out", "a", "b"), rel("in", "c", "a"), rel("other", "b", "c")];
    expect(ids(drawableRelations(list, canvas, new Set(), new Set(["a"])))).toEqual(["out", "in"]);
  });
});

describe("grouping", () => {
  it("lists relation types largest first", () => {
    const list = [
      rel("1", "a", "b", { type: "few" }),
      rel("2", "a", "b", { type: "many" }),
      rel("3", "b", "c", { type: "many" }),
    ];
    expect(groupByRelationType(list).map((g) => [g.type, ids(g.relations)])).toEqual([
      ["many", ["2", "3"]],
      ["few", ["1"]],
    ]);
  });

  it("puts both directions between two cards in one pair", () => {
    const pairs = groupByCardPair([rel("1", "a", "b"), rel("2", "b", "a"), rel("3", "a", "c")]);
    expect(pairs.map(ids)).toEqual([["1", "2"], ["3"]]);
  });
});
