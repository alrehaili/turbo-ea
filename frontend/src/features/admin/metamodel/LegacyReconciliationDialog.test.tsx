/** Read-only legacy-asset preview (fix plan Part 02). */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within } from "@testing-library/react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => ({
  useMetamodel: () => ({ types: [], relationTypes: [], getType: () => undefined }),
}));

import { mockApi } from "@/test/apiMock";
import { renderWithProviders } from "@/test/render";
import LegacyReconciliationDialog from "./LegacyReconciliationDialog";

const URL = "/metamodel/legacy-reconciliation";

beforeEach(() => mockApi.reset());

describe("LegacyReconciliationDialog", () => {
  it("lists hidden types with counts, a sample and mapping candidates", async () => {
    mockApi.on("get", URL, {
      total_cards: 7,
      types: [
        {
          type: "LegacyApp",
          card_count: 6,
          relation_count: 3,
          sample: ["A", "B", "C", "D", "E", "F"].map((n) => ({ id: n, name: n })),
          candidates: ["Application", "Service"],
          mapping: "ambiguous",
        },
        { type: "Orphan", card_count: 1, relation_count: 0, sample: [{ id: "o", name: "O" }],
          candidates: [], mapping: "unmapped" },
      ],
    });
    renderWithProviders(<LegacyReconciliationDialog open onClose={() => {}} />);
    const row = (await screen.findByText("LegacyApp")).closest("tr")!;
    expect(within(row).getByText("A, B, C, D, E …")).toBeInTheDocument();
    expect(within(row).getByText("6")).toBeInTheDocument();
    expect(within(row).getByText("3")).toBeInTheDocument();
    expect(within(row).getByText("Ambiguous — choose per card")).toBeInTheDocument();
    expect(within(row).getByText("Application, Service")).toBeInTheDocument();
    const orphan = screen.getByText("Orphan").closest("tr")!;
    expect(within(orphan).getByText("No candidate")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /convert|apply/i })).not.toBeInTheDocument();
  });

  it("says when no hidden type holds cards", async () => {
    mockApi.on("get", URL, { total_cards: 0, types: [] });
    renderWithProviders(<LegacyReconciliationDialog open onClose={() => {}} />);
    expect(await screen.findByText("No hidden card type holds active cards.")).toBeInTheDocument();
  });

  it("reports a failed load", async () => {
    mockApi.fail("get", URL, 500);
    renderWithProviders(<LegacyReconciliationDialog open onClose={() => {}} />);
    expect(await screen.findByText("The preview could not be loaded.")).toBeInTheDocument();
  });

  it("does not fetch while closed", () => {
    renderWithProviders(<LegacyReconciliationDialog open={false} onClose={() => {}} />);
    expect(mockApi.callsOf("get", URL)).toHaveLength(0);
  });
});
