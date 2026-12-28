import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn(), upload: vi.fn() },
  ApiError: class extends Error {},
}));

import type { FieldDef } from "@/types";
import KeyFacts from "./KeyFacts";

const accessMethod: FieldDef = {
  key: "accessMethod",
  label: "Access Method",
  type: "multiple_select",
  options: [
    { key: "web", label: "Web Browser" },
    { key: "desktop", label: "Desktop client installed" },
  ],
};
const deployment: FieldDef = {
  key: "deployment",
  label: "Deployment Model",
  type: "single_select",
  options: [{ key: "onPrem", label: "On-Premises" }],
};

describe("KeyFacts", () => {
  it("shows each field as a label over its value", () => {
    render(
      <KeyFacts
        fields={[accessMethod, deployment]}
        attributes={{ accessMethod: ["web"], deployment: "onPrem" }}
      />,
    );
    const facts = within(screen.getByTestId("key-facts"));
    expect(facts.getAllByRole("term").map((el) => el.textContent)).toEqual([
      "Access Method",
      "Deployment Model",
    ]);
    expect(facts.getAllByRole("definition").map((el) => el.textContent)).toEqual([
      "Web Browser",
      "On-Premises",
    ]);
  });

  it("lets every value shrink to its column, so chips never reach the next one", () => {
    render(
      <KeyFacts
        fields={[accessMethod, deployment]}
        attributes={{ accessMethod: ["web"], deployment: "onPrem" }}
      />,
    );
    const values = screen.getAllByRole("definition");
    expect(values).toHaveLength(2);
    for (const value of values) {
      expect(parseFloat(getComputedStyle(value.firstElementChild!).minWidth)).toBe(0);
    }
  });
});
