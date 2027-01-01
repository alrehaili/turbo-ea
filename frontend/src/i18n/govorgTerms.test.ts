/** [FORK] The GovOrg metamodel calls the DataObject card "Data Entity": so does every screen. */
import { beforeAll, describe, expect, it } from "vitest";
import i18n, { applyGovorgWording, loadLanguage } from "./index";

type Node = { [key: string]: Node | string };

/** Names other standards own: an ArchiMate element and a BPMN shape. */
const STANDARD_NAMES = ["common:archimate.elements.data-object", "bpm:elementTypes.dataObjectReference"];

function flatten(node: Node, prefix = ""): [string, string][] {
  return Object.entries(node).flatMap(([key, value]) =>
    typeof value === "string" ? [[prefix + key, value] as [string, string]] : flatten(value, `${prefix}${key}.`),
  );
}

function stringsOf(lng: string): [string, string][] {
  const bundles = i18n.getDataByLanguage(lng) as unknown as Record<string, Node>;
  return Object.entries(bundles)
    .filter(([ns]) => ns !== "govorgTerms")
    .flatMap(([ns, data]) => flatten(data).map(([key, value]) => [`${ns}:${key}`, value] as [string, string]));
}

describe("GovOrg wording of the data entity", () => {
  let standard = "";

  beforeAll(async () => {
    await loadLanguage("ar");
    standard = i18n.getFixedT("en", "nav")("reports.about.dataOwnership");
    applyGovorgWording();
  });

  it("replaces the standard name in the Reports menu, in both languages", () => {
    expect(standard).toBe("Who owns each data object, and which have no owner.");
    expect(i18n.getFixedT("en", "nav")("reports.about.dataOwnership")).toBe(
      "Who owns each data entity, and which have no owner.",
    );
    expect(i18n.getFixedT("ar", "nav")("reports.about.dataOwnership")).toContain("كيان بيانات");
  });

  it("leaves no screen text that still says data object", () => {
    const left = (lng: string, word: RegExp) =>
      stringsOf(lng)
        .filter(([key, value]) => word.test(value) && !STANDARD_NAMES.includes(key))
        .map(([key]) => key);
    expect(left("en", /data ?objects?/i)).toEqual([]);
    expect(left("ar", /كائن(ات)? (ال)?بيانات/)).toEqual([]);
  });
});
