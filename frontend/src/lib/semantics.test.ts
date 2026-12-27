import { afterEach, describe, expect, it } from "vitest";
import { isDeliveryWork, setSemanticProfile } from "./semantics";

afterEach(() => setSemanticProfile("nora"));

describe("isDeliveryWork", () => {
  it.each(["nora", "govorg"])("knows both kinds of delivery work on %s", (profile) => {
    setSemanticProfile(profile);
    expect(["Initiative", "Project", "Application", ""].map(isDeliveryWork)).toEqual([true, true, false, false]);
  });
});
