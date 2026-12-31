import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { DmContent, DmInventoryComparison } from "@/types";
import InventoryComparisonPanel from "./InventoryComparisonPanel";

const state = vi.hoisted(() => ({ data: null as DmInventoryComparison | null, refetch: vi.fn() }));
vi.mock("@/hooks/useApiQuery", () => ({
  useApiQuery: () => ({ data: state.data, loading: false, error: null, refetch: state.refetch }),
}));
const content = {
  entities: [
    { id: "a", name: "Supplier" },
    { id: "b", name: "Contract" },
  ],
  concept_relationships: [{ id: "r", name: "uses" }],
  traces: [],
} as unknown as DmContent;
beforeEach(() => {
  state.refetch.mockReset();
  state.data = {
    basis: { draft: true },
    checked_at: "now",
    counts: { matched: 0, changed: 1, missing: 1, manual: 0, new: 0 },
    matched: [],
    changed: [{ relationship_id: "r", reasons: ["inventory_changed"] }],
    missing: [{ relationship_id: "gone", reason: "deleted" }],
    manual: [],
    new: [],
    truncated: false,
  };
});
describe("inventory comparison", () => {
  it("only changes the model through explicit accept and detach commands", async () => {
    const run = vi.fn().mockResolvedValue(true);
    render(<InventoryComparisonPanel modelId="m" content={content} readOnly={false} onClose={vi.fn()} onRun={run} />);
    expect(run).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Accept inventory change" }));
    expect(run).toHaveBeenCalledWith([{ op: "concept_relationship.update", id: "r", accept_inventory: true }]);
    await waitFor(() => expect(state.refetch).toHaveBeenCalledOnce());
    await userEvent.click(screen.getAllByRole("button", { name: "Keep as designed (detach)" })[0]);
    expect(run).toHaveBeenLastCalledWith([{ op: "concept_relationship.update", id: "r", detach_inventory: true }]);
  });
  it("readers can compare but cannot accept or detach", () => {
    render(<InventoryComparisonPanel modelId="m" content={content} readOnly onClose={vi.fn()} onRun={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Accept inventory change" })).toBeDisabled();
    screen.getAllByRole("button", { name: "Keep as designed (detach)" }).forEach((b) => expect(b).toBeDisabled());
  });
  it("accepts a matching manual relationship in one atomic replacement", async () => {
    state.data!.changed = [];
    state.data!.missing = [];
    state.data!.new = [
      {
        type: "rel",
        source_id: "card-a",
        target_id: "card-b",
        label: "uses",
        reverse_label: null,
        source_end: { entity_id: "a" },
        target_end: { entity_id: "b" },
        matches_relationship_id: "r",
      },
    ];
    const run = vi.fn().mockResolvedValue(true);
    render(<InventoryComparisonPanel modelId="m" content={content} readOnly={false} onClose={vi.fn()} onRun={run} />);
    await userEvent.click(screen.getByRole("button", { name: "Accept inventory change" }));
    expect(run).toHaveBeenCalledWith([
      { op: "concept_relationship.delete", id: "r" },
      expect.objectContaining({
        op: "concept_relationship.create",
        id: expect.any(String),
        inventory: { type: "rel", source_id: "card-a", target_id: "card-b" },
      }),
    ]);
  });
  it("lists concepts the inventory does not have or names differently, and offers to resolve each", async () => {
    const run = vi.fn().mockResolvedValue(true), onRegister = vi.fn();
    const linked = {
      ...content,
      traces: [{ id: "t", entity_id: "b", card_id: "k", mapping_kind: "realizes_concept", card: { id: "k", type: "DataObject", name: "Agreement" } }],
    } as unknown as DmContent;
    render(<InventoryComparisonPanel modelId="m" content={linked} readOnly={false} onClose={vi.fn()} onRun={run} onRegister={onRegister} />);
    await userEvent.click(screen.getByRole("button", { name: "Register Supplier in the inventory" }));
    expect(onRegister).toHaveBeenCalledWith("a");
    await userEvent.click(screen.getByRole("button", { name: "Use the inventory name" }));
    expect(run).toHaveBeenCalledWith([{ op: "entity.update", id: "b", name: "Agreement" }]);
  });
});
