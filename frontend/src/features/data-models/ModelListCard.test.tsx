import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import "@/i18n";
import type { DmModelSummary } from "@/types";
import ModelListCard from "./ModelListCard";

const model = (over: Partial<DmModelSummary> = {}): DmModelSummary => ({
  id: "m1", name: "Licensing", kind: "logical", architecture_state: "none", status: "draft",
  description: null, revision: 1, updated_at: null, access: "open", my_access: "manage", ...over,
});
const show = (over: Partial<DmModelSummary> = {}) =>
  render(<ModelListCard model={model(over)} onOpen={vi.fn()} onMenu={vi.fn()} />);

describe("ModelListCard", () => {
  it("wraps a long name to two lines and keeps all of it at hand", () => {
    const name = "Licensing and permits for commercial establishments in the eastern region";
    show({ name });
    const heading = screen.getByTitle(name);
    expect(heading).toHaveTextContent(name);
    expect(heading).toHaveStyle({ overflow: "hidden" });
    expect(getComputedStyle(heading).whiteSpace).not.toBe("nowrap");
  });

  it("always says whose the model is, first", () => {
    show({ domains: [{ id: "d", name: "Party" }] } as Partial<DmModelSummary>);
    expect(screen.getByTitle("Owner: Not recorded")).toBeInTheDocument();
    expect(screen.getAllByTitle(/^(Owner|Data domain): /).map((x) => x.title)).toEqual(["Owner: Not recorded", "Data domain: Party"]);
  });

  it("names the owner", () => {
    show({ owner: { id: "u", display_name: "Noura" } });
    expect(screen.getByTitle("Owner: Noura")).toBeInTheDocument();
  });
});
