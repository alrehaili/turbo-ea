import { beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { DmAttribute } from "@/types";

vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api: { post: vi.fn() },
}));

import { api } from "@/api/client";
import InventoryAttributes, { compareAttributes, type InventoryAttribute } from "./InventoryAttributes";

const attribute = (id: string, name: string) => ({ id, name, entity_id: "e", logical_type: "text", nullable: true, ordinal: 1, definition: null }) as DmAttribute;
const recorded: InventoryAttribute[] = [
  { card_id: "k1", name: " EMAIL ", description: null },
  { card_id: "k2", name: "Phone", description: "Work phone" },
  { card_id: "k3", name: "City", description: null },
];
const mine = [attribute("a1", "email"), attribute("a2", "score")];

it("compares by name, ignoring case and spaces around it", () => {
  const { matches, missing } = compareAttributes(mine, recorded);
  expect(matches).toEqual({ a1: "same", a2: "modelOnly" });
  expect(missing.map((a) => a.name)).toEqual(["Phone", "City"]);
});

describe("InventoryAttributes", () => {
  const onRun = vi.fn();
  function Host({ canAdd = true }: { canAdd?: boolean }) {
    const [inventory, setInventory] = useState<InventoryAttribute[] | null>(null);
    return <InventoryAttributes modelId="m" entityId="e" cardId="card" attributes={mine} inventory={inventory} onLoaded={setInventory} canAdd={canAdd} onRun={onRun} />;
  }
  beforeEach(() => {
    onRun.mockReset();
    vi.mocked(api.post).mockReset().mockResolvedValue([{ card: { id: "card" }, attributes: recorded }]);
  });

  it("reads the inventory on request and adds only what is asked for", async () => {
    render(<Host />);
    expect(api.post).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Compare with inventory" }));
    expect(await screen.findByText("1 also in the inventory · 1 only in this model · 2 only in the inventory")).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith("/data-models/m/inventory-proposal", { card_ids: ["card"] });
    expect(onRun).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Add Phone from the inventory" }));
    expect(onRun).toHaveBeenCalledWith([
      { op: "attribute.create", entity_id: "e", name: "Phone", logical_type: "text", nullable: true, definition: "Work phone" },
    ]);
    await userEvent.click(screen.getByRole("button", { name: "Add 2 missing attributes" }));
    expect(onRun.mock.calls[1][0]).toHaveLength(2);
  });

  it("a reader may compare but not add", async () => {
    render(<Host canAdd={false} />);
    await userEvent.click(screen.getByRole("button", { name: "Compare with inventory" }));
    expect(await screen.findByRole("button", { name: "Add Phone from the inventory" })).toBeDisabled();
  });

  it("shows why the comparison failed", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("Card not found"));
    render(<Host />);
    await userEvent.click(screen.getByRole("button", { name: "Compare with inventory" }));
    expect(await screen.findByText("Card not found")).toBeInTheDocument();
  });
});
