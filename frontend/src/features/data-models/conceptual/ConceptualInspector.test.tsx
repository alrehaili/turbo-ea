import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import type { DmContent } from "@/types";
import ConceptualInspector from "./ConceptualInspector";

vi.mock("@/hooks/useApiQuery", () => ({ useApiQuery: () => ({ data: undefined, loading: false }) }));
vi.mock("@/hooks/useMetamodel", () => ({ useMetamodel: () => ({ types: [] }) }));
const content = {
  entities: [{ id: "e", name: "Supplier", definition: "A party", group_id: null }],
  groups: [{ id: "g", name: "Supply", description: "Procurement", ordinal: 0, domain_card_id: null }],
  context_refs: [{ id: "c", card_id: "card", role: "context" }],
  traces: [],
} as unknown as DmContent;

describe("conceptual inspector", () => {
  it("edits a draft concept without creating an inventory card or a key", async () => {
    const run = vi.fn().mockResolvedValue(true);
    render(
      <MemoryRouter>
        <ConceptualInspector content={content} selected={{ kind: "concept", id: "e" }} readOnly={false} onRun={run} />
      </MemoryRouter>,
    );
    await userEvent.clear(screen.getByLabelText("Name"));
    await userEvent.type(screen.getByLabelText("Name"), "Vendor");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(run).toHaveBeenCalledWith([
      { op: "entity.update", id: "e", name: "Vendor", definition: "A party", group_id: null },
    ]);
  });
  it("edits a group without deleting its concepts or an unseen domain association", async () => {
    const run = vi.fn().mockResolvedValue(true);
    render(
      <MemoryRouter>
        <ConceptualInspector content={content} selected={{ kind: "group", id: "g" }} readOnly={false} onRun={run} />
      </MemoryRouter>,
    );
    await userEvent.type(screen.getByLabelText("Name"), " chain");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(run).toHaveBeenCalledWith([
      { op: "group.update", id: "g", name: "Supply chain", description: "Procurement", ordinal: 0 },
    ]);
  });
  it("keeps editing disabled for a reader", () => {
    render(
      <MemoryRouter>
        <ConceptualInspector content={content} selected={{ kind: "concept", id: "e" }} readOnly onRun={vi.fn()} />
      </MemoryRouter>,
    );
    expect(screen.getByLabelText("Name")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
  });
});
