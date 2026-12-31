import { describe, expect, it } from "vitest";

import * as viaCardDetail from "@/features/cards/sections/cardDetailUtils";
import type { FieldDef } from "@/types";

import {
  isEmptyAttrValue,
  isEnforcedRequiredField,
  isValidUrl,
  isWriteLockedField,
  missingRequiredFields,
  numberProblem,
  requiredFieldState,
} from "./fieldRules";

describe("numberProblem", () => {
  const hours = { type: "number", min: 0 } as const;
  const count = { type: "number", min: 0, integer: true } as const;

  it.each([
    [hours, 0, null],
    [hours, 0.25, null],
    [hours, -0.5, "min"],
    [count, 0, null],
    [count, 12, null],
    [count, 2.5, "integer"],
    [count, "2.5", "integer"],
    [count, -2.5, "min"],
    [{ type: "number", min: 5 } as const, 4, "min"],
    [{ type: "number" } as const, -2.5, null],
    [{ type: "text", min: 0 } as const, -1, null],
  ])("%o with %s is %s", (field, value, expected) => {
    expect(numberProblem(field, value)).toBe(expected);
  });

  it("leaves an empty field alone", () => {
    for (const empty of [undefined, null, ""]) expect(numberProblem({ ...hours, min: 1 }, empty)).toBeNull();
  });

  it("does not hold a stored value to a limit that came later", () => {
    expect(numberProblem(hours, -1, -1)).toBeNull();
    expect(numberProblem(hours, -2, -1)).toBe("min");
  });

  it("leaves text that is no number to the type check", () => {
    expect(numberProblem(count, "abc")).toBeNull();
  });
});

describe("isValidUrl", () => {
  it("accepts an empty value: an empty link is not a wrong link", () => {
    expect(isValidUrl("")).toBe(true);
  });

  it.each(["http://example.com", "https://example.com/a?b=1", "mailto:jane@example.com"])(
    "accepts %s",
    (value) => {
      expect(isValidUrl(value)).toBe(true);
    },
  );

  it("ignores white space around the address", () => {
    expect(isValidUrl("  https://example.com  ")).toBe(true);
  });

  it.each([
    "example.com",
    "ftp://example.com",
    "javascript:alert(1)",
    "//example.com",
    "see https://example.com",
    "x mailto:jane@example.com",
  ])("refuses %s", (value) => {
    expect(isValidUrl(value)).toBe(false);
  });
});

describe("missingRequiredFields", () => {
  const fields: FieldDef[] = [
    { key: "owner", label: "Owner", type: "text", required: true },
    { key: "vendor", label: "Vendor", type: "text", required: true },
  ];
  const typeConfig = {
    fields_schema: [{ fields }],
    subtypes: [
      { key: "saas", hidden_fields: ["vendor"] },
      { key: "onprem" },
    ],
  };

  it("hides only the fields of the subtype asked for, even when it is not the first", () => {
    const keys = missingRequiredFields(typeConfig, "onprem", {}).map((f) => f.key);
    expect(keys).toEqual(["owner", "vendor"]);
  });

  it("leaves out the fields the first subtype hides", () => {
    const keys = missingRequiredFields(typeConfig, "saas", {}).map((f) => f.key);
    expect(keys).toEqual(["owner"]);
  });

  it("hides nothing for a subtype that is not in the list", () => {
    const keys = missingRequiredFields(typeConfig, "other", {}).map((f) => f.key);
    expect(keys).toEqual(["owner", "vendor"]);
  });
});

// The rules moved here from `cardDetailUtils`, whose suite still exercises
// them; every existing call site must keep getting these very functions.
describe("cardDetailUtils re-exports", () => {
  it("hands out the same functions", () => {
    expect(viaCardDetail.isEmptyAttrValue).toBe(isEmptyAttrValue);
    expect(viaCardDetail.isEnforcedRequiredField).toBe(isEnforcedRequiredField);
    expect(viaCardDetail.isValidUrl).toBe(isValidUrl);
    expect(viaCardDetail.isWriteLockedField).toBe(isWriteLockedField);
    expect(viaCardDetail.missingRequiredFields).toBe(missingRequiredFields);
    expect(viaCardDetail.numberProblem).toBe(numberProblem);
    expect(viaCardDetail.requiredFieldState).toBe(requiredFieldState);
  });
});
