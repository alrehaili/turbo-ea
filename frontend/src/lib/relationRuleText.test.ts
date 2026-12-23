import { afterEach, describe, expect, it } from "vitest";
import i18n from "@/i18n";
import ar from "@/i18n/locales/ar/validation.json";
import en from "@/i18n/locales/en/validation.json";
import { relationRuleText } from "./relationRuleText";

const LIMIT = {
  code: "relation_limit_reached",
  message: "server text",
  params: { card: "R&D <Portal>", relation: { en: "Owned By", ar: "مملوك من" }, limit: 1 },
};

afterEach(async () => {
  await i18n.changeLanguage("en");
});

describe("relationRuleText", () => {
  it("fills the English sentence and leaves the card's name as typed", () => {
    expect(relationRuleText(LIMIT)).toBe(
      '"R&D <Portal>" has reached its limit of 1 for "Owned By". Remove the current link or give it an end date first.',
    );
  });

  it("speaks Arabic, with the Arabic name of the link", async () => {
    i18n.addResourceBundle("ar", "validation", ar, true, true);
    await i18n.changeLanguage("ar");
    const text = relationRuleText(LIMIT);
    expect(text).toContain("مملوك من");
    expect(text).toContain("بلغت");
  });

  it("falls back to the English name when a language has none", async () => {
    i18n.addResourceBundle("ar", "validation", ar, true, true);
    await i18n.changeLanguage("ar");
    const detail = { code: "relation_cycle", params: { card: "X", relation: { en: "Replaces" } } };
    expect(relationRuleText(detail)).toContain("Replaces");
  });

  it("works without params", () => {
    expect(relationRuleText({ code: "relation_card_missing" })).toBe(
      en["relationRule.relation_card_missing"],
    );
  });

  it.each([undefined, null, "text", [], {}, { code: 5 }, { code: "something_else" }])(
    "is undefined for another error: %j",
    (detail) => {
      expect(relationRuleText(detail)).toBeUndefined();
    },
  );
});
