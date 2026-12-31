/** Registering a concept: one card, linked, and never a silent duplicate. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const found = vi.hoisted(() => ({ items: [] as { id: string; name: string }[] }));
vi.mock("@/hooks/useApiQuery", () => ({ useApiQuery: () => ({ data: { items: found.items }, loading: false, error: null }) }));
vi.mock("@/hooks/useMetamodel", () => ({
  useMetamodel: () => ({ types: [{ key: "DataObject", label: "Data Object", translations: {} }] }),
}));
vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api: { post: vi.fn() },
}));

import { api } from "@/api/client";
import RegisterConceptDialog from "./RegisterConceptDialog";

const concept = { id: "c1", name: "Supplier", definition: "Who we buy from" };
const link = (cardId: string) => [{ op: "trace.create", entity_id: "c1", card_id: cardId, mapping_kind: "realizes_concept" }];
const show = (onRun = vi.fn().mockResolvedValue(true)) => {
  const onClose = vi.fn();
  render(<RegisterConceptDialog concept={concept} conceptTypes={["DataObject"]} onRun={onRun} onClose={onClose} />);
  return { onRun, onClose };
};

beforeEach(() => {
  found.items = [];
  vi.mocked(api.post).mockReset().mockResolvedValue({ id: "new-card" });
});

describe("RegisterConceptDialog", () => {
  it("creates nothing until confirmed, then one card with the concept's text, linked to it", async () => {
    const { onRun, onClose } = show();
    expect(api.post).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Create card and link" }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(api.post).toHaveBeenCalledWith("/cards", { type: "DataObject", name: "Supplier", description: "Who we buy from" });
    expect(onRun).toHaveBeenCalledWith(link("new-card"));
  });

  it("offers a card that already carries the name, and creates none when it is used", async () => {
    found.items = [{ id: "old", name: "Supplier" }, { id: "far", name: "Contract" }];
    const { onRun, onClose } = show();
    expect(screen.queryByRole("button", { name: "Use the card Contract" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Use the card Supplier" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onRun).toHaveBeenCalledWith(link("old"));
    expect(api.post).not.toHaveBeenCalled();
  });

  it("retries the link without creating a second card", async () => {
    const { onRun, onClose } = show(vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true));
    await userEvent.click(screen.getByRole("button", { name: "Create card and link" }));
    expect(await screen.findByText("The concept could not be linked to the card. Try again.")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.click(await screen.findByRole("button", { name: "Link the created card" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(onRun).toHaveBeenCalledTimes(2);
  });
});
