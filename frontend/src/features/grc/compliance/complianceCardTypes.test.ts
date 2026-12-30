import { afterEach, describe, expect, it } from "vitest";
import { setSemanticProfile } from "@/lib/semantics";
import { cardTypeShown, complianceCardTypes, OTHER_TYPES } from "./complianceCardTypes";

const AI = ["AIUseCase", "AIModel", "AIAgent", "AIKnowledgeBase"];

afterEach(() => setSemanticProfile("nora"));

describe("complianceCardTypes", () => {
  it("offers the AI building blocks on GovOrg", () => {
    setSemanticProfile("govorg");
    expect(complianceCardTypes()).toEqual(["Application", "TechnologyProduct", ...AI, OTHER_TYPES]);
    expect(cardTypeShown("AIAgent", new Set(["AIAgent"]))).toBe(true);
    expect(cardTypeShown("AIAgent", new Set([OTHER_TYPES]))).toBe(false);
    expect(cardTypeShown("Server", new Set([OTHER_TYPES]))).toBe(true);
  });

  it("leaves the standard metamodel's list alone", () => {
    expect(complianceCardTypes()).toEqual(["Application", "ITComponent"]);
  });
});
