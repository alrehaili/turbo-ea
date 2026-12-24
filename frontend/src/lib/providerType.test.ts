import { describe, expect, it } from "vitest";
import { makeCardType, makeRelationType } from "@/test/fixtures/metamodel";
import { providerTypeKeys } from "./semantics";
import { resolveProviderLink } from "./providerType";

const PROVIDER = makeCardType({ key: "Provider", label: "Provider" });
const SP = makeCardType({ key: "ServiceProvider", label: "Service Provider" });
const ITC = makeCardType({ key: "ITComponent", label: "IT Component" });

const rel = (key: string, source: string, target: string, extra: object = {}) =>
  makeRelationType({ key, source_type_key: source, target_type_key: target, ...extra });

describe("resolveProviderLink", () => {
  it("tries Provider before ServiceProvider", () => {
    expect(providerTypeKeys()).toEqual(["Provider", "ServiceProvider"]);
  });

  it("is null without a card type or a visible provider type", () => {
    expect(resolveProviderLink([PROVIDER], [], "")).toBeNull();
    expect(resolveProviderLink([ITC], [], "ITComponent")).toBeNull();
    expect(resolveProviderLink([{ ...PROVIDER, is_hidden: true }], [], "ITComponent")).toBeNull();
  });

  it("links Provider with the provider as source when the relation runs from it", () => {
    const r = rel("relProviderToITC", "Provider", "ITComponent");
    expect(resolveProviderLink([PROVIDER, SP], [r], "ITComponent")).toEqual({
      providerTypeKey: "Provider",
      relationType: r,
      providerIsSource: true,
    });
  });

  it("uses ServiceProvider when Provider is hidden, with the card as source", () => {
    const hiddenRel = rel("relProviderToITC", "Provider", "ITComponent");
    const spRel = rel("relITCProvidedBy", "ITComponent", "ServiceProvider");
    expect(
      resolveProviderLink([{ ...PROVIDER, is_hidden: true }, SP], [hiddenRel, spRel], "ITComponent"),
    ).toEqual({ providerTypeKey: "ServiceProvider", relationType: spRel, providerIsSource: false });
  });

  it("prefers a related candidate over an unrelated one listed first", () => {
    const spRel = rel("relITCProvidedBy", "ITComponent", "ServiceProvider");
    const link = resolveProviderLink([PROVIDER, SP], [spRel], "ITComponent");
    expect(link?.providerTypeKey).toBe("ServiceProvider");
    expect(link?.relationType).toBe(spRel);
  });

  it("falls back to the first visible provider type, unlinked, when none is related", () => {
    expect(resolveProviderLink([SP, PROVIDER], [], "Application")).toEqual({
      providerTypeKey: "Provider",
      relationType: null,
      providerIsSource: true,
    });
    expect(resolveProviderLink([SP], [], "Application")?.providerTypeKey).toBe("ServiceProvider");
  });

  it("skips hidden relation types and ones for another card type", () => {
    const hidden = rel("relHidden", "Provider", "ITComponent", { is_hidden: true });
    const other = rel("relOther", "Provider", "Application");
    expect(resolveProviderLink([PROVIDER], [hidden, other], "ITComponent")?.relationType).toBeNull();
  });

  it("picks the lowest sort order, then the key", () => {
    const a = rel("relB", "Provider", "ITComponent", { sort_order: 1 });
    const b = rel("relA", "Provider", "ITComponent", { sort_order: 1 });
    const c = rel("relC", "Provider", "ITComponent", { sort_order: 0 });
    expect(resolveProviderLink([PROVIDER], [a, b], "ITComponent")?.relationType?.key).toBe("relA");
    expect(resolveProviderLink([PROVIDER], [a, b, c], "ITComponent")?.relationType?.key).toBe("relC");
    const unset = { ...rel("relZ", "Provider", "ITComponent"), sort_order: undefined } as never;
    expect(resolveProviderLink([PROVIDER], [a, unset], "ITComponent")?.relationType?.key).toBe("relZ");
  });
});
