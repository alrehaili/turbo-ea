import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

import "@/i18n";
import type { FieldDef } from "@/types";
import CardFieldInput from "./CardFieldInput";

const users = { key: "numberOfUsers", label: "Number of Users", type: "number", min: 0, integer: true } as FieldDef;
const show = (value: unknown) => {
  render(<CardFieldInput field={users} value={value} onChange={vi.fn()} />);
  return screen.getByRole("spinbutton");
};

describe("CardFieldInput — the limits of a number", () => {
  it.each([
    [-1, "Enter 0 or more"],
    [2.5, "Enter a whole number"],
  ])("%s: %s", (value, message) => {
    expect(show(value)).toBeInvalid();
    expect(screen.getByText(message)).toBeInTheDocument();
  });

  it.each([[0], [12], [undefined]])("%s is fine", (value) => {
    expect(show(value)).not.toBeInvalid();
    expect(screen.queryByText(/^Enter/)).not.toBeInTheDocument();
  });
});
