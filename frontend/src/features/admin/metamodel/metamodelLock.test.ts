import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/api/client";
import type { FieldDef } from "@/types";
import {
  canEditField,
  isDefinitionField,
  isDefinitionRow,
  metamodelErrorMessage,
} from "./metamodelLock";

const field = (extra: Partial<FieldDef>) => ({ key: "a", label: "A", type: "text", ...extra });
const t = vi.fn((key: string, opts?: { items?: string }) => `${key}|${opts?.items ?? ""}`) as never;

describe("metamodelLock", () => {
  it("tells definition rows and fields from the workspace's own", () => {
    expect(isDefinitionRow({ source_profile: "govorg" })).toBe(true);
    expect(isDefinitionRow({ source_profile: null })).toBe(false);
    expect(isDefinitionRow(undefined)).toBe(false);
    expect(isDefinitionField(field({ ref: "ST-01-A003" }))).toBe(true);
    expect(isDefinitionField(field({}))).toBe(false);
  });

  it("offers the field editor for a local field and for an open list only", () => {
    expect(canEditField(field({}))).toBe(true);
    expect(canEditField(field({ ref: "X" }))).toBe(false);
    expect(canEditField(field({ ref: "X", open_options: true }))).toBe(true);
  });

  it("names what is locked, and passes any other message through", () => {
    const locked = new ApiError("raw", 409, { error: "metamodel_locked", items: ["label", "Scope"] });
    expect(metamodelErrorMessage(locked, t, "f")).toBe(
      "admin:metamodel.release.locked|label, Scope",
    );
    const bare = new ApiError("raw", 409, { error: "metamodel_locked" });
    expect(metamodelErrorMessage(bare, t, "f")).toBe("admin:metamodel.release.locked|");
    expect(metamodelErrorMessage(new Error("Boom"), t, "f")).toBe("Boom");
    expect(metamodelErrorMessage("?", t, "f")).toBe("f");
  });
});
