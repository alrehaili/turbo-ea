/**
 * The plateau time-slice (fix plan Part 07): a card whose every date is after
 * the plateau is "Not started", never counted under its first dated phase, and
 * the slice says it is projected from today's dates.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => ({
  useMetamodel: () => ({ types: [], relationTypes: [], getType: () => undefined }),
}));

import { mockApi } from "@/test/apiMock";
import { renderWithProviders } from "@/test/render";
import PlateausSegmentsPanel from "./PlateausSegmentsPanel";

const PLATEAU = { id: "p1", name: "2026 Interim", description: null, target_date: "2026-06-01" };

beforeEach(() => {
  mockApi.reset();
  mockApi.on("get", "/nora-segments", []);
  mockApi.on("get", "/nora-plateaus", [PLATEAU]);
});

async function openSlice() {
  renderWithProviders(<PlateausSegmentsPanel canManage={false} />);
  await screen.findByText("2026 Interim · 2026-06-01");
  fireEvent.click(screen.getByRole("button", { name: "Time-slice" }));
  return screen.findByRole("dialog");
}

describe("PlateausSegmentsPanel time-slice", () => {
  it("shows Not started apart from the phases, and says the slice is projected", async () => {
    mockApi.on("get", "/nora-plateaus/p1/landscape", {
      total: 5,
      phases: { not_started: 2, plan: 0, phaseIn: 0, active: 1, phaseOut: 0, endOfLife: 1, unknown: 1 },
      states: { current: 5, transition: 0, target: 0 },
      inconsistent_dates: 1,
      basis: "projected_from_current_dates",
    });
    const dialog = await openSlice();
    expect(await within(dialog).findByText("Not started: 2")).toBeInTheDocument();
    expect(within(dialog).getByText("Active: 1")).toBeInTheDocument();
    expect(within(dialog).getByTestId("slice-projected")).toHaveTextContent(/not a recorded snapshot/);
    expect(within(dialog).getByTestId("slice-inconsistent")).toHaveTextContent(
      "1 card has lifecycle dates out of order",
    );
  });

  it("says nothing about out-of-order dates when there are none, and reports a failed load", async () => {
    mockApi.on("get", "/nora-plateaus/p1/landscape", {
      total: 1,
      phases: { active: 1 },
      states: { current: 1 },
      inconsistent_dates: 0,
    });
    const dialog = await openSlice();
    expect(await within(dialog).findByText("Not started: 0")).toBeInTheDocument();
    expect(within(dialog).queryByTestId("slice-inconsistent")).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));

    mockApi.fail("get", "/nora-plateaus/p1/landscape", 500, "boom");
    fireEvent.click(screen.getByRole("button", { name: "Time-slice" }));
    expect(
      await within(await screen.findByRole("dialog")).findByText("The time-slice could not be loaded."),
    ).toBeInTheDocument();
  });
});
