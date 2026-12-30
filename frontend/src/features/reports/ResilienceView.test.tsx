/** Resilience: a recovery target without a field is not available, never missing. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));

import { mockApi } from "@/test/apiMock";
import { hookState, withMetamodel } from "@/test/hooks";
import type { CardType } from "@/types";
import ResilienceView from "./ResilienceView";

function show(available: boolean, row: Record<string, unknown> = {}) {
  mockApi.on("get", "/reports/resilience", {
    summary: { critical_services: 1, spof_count: 0, supplier_spofs: 0, rto_rpo_gaps: available ? 1 : 0 },
    recovery_targets_available: available,
    critical_services: [
      { id: "a", name: "Portal", type: "Application", criticality: "critical", rto: "4 hours", rpo: null, recovery_tier: null, chain_size: 1, ...row },
    ],
    spofs: [],
    rto_rpo_gaps: available
      ? [{ id: "a", name: "Portal", missing: ["rpo"], risk_id: null, risk_reference: null }]
      : [],
  });
  render(
    <MemoryRouter>
      <ResilienceView />
    </MemoryRouter>,
  );
}

describe("ResilienceView", () => {
  beforeEach(() => {
    mockApi.reset();
    hookState.metamodel.types = [];
  });

  it("names a missing target and offers a risk", async () => {
    mockApi.on("post", "/risks/promote/resilience/a", {});
    show(true);
    expect(await screen.findByText("4 hours")).toBeInTheDocument();
    // The chip of the empty target, beside the column header of the same name.
    expect(screen.getAllByText("Missing")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Create risk" }));
    await waitFor(() =>
      expect(mockApi.callsOf("post").map((c) => c.path)).toContain("/risks/promote/resilience/a"),
    );
  });

  it("says that targets are not available when there is no field for them", async () => {
    show(false);
    expect(
      await screen.findByText("Recovery targets are not available: applications have no RTO or RPO field."),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Missing")).toHaveLength(1);
    expect(screen.queryByText("All critical services have recovery objectives defined.")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create risk" })).not.toBeInTheDocument();
  });

  it("shows hours with their unit, 0 as a target, and the tier by its name", async () => {
    withMetamodel(
      [
        {
          key: "Application",
          label: "Application",
          fields_schema: [
            {
              section: "Resilience & Recovery",
              fields: [
                {
                  key: "recoveryTier",
                  label: "Recovery Tier",
                  type: "single_select",
                  options: [{ key: "tier1", label: "Tier 1 – Recover First" }],
                },
              ],
            },
          ],
        } as unknown as CardType,
      ],
      [],
    );
    show(true, { rto: 0, rpo: 1, recovery_tier: "tier1" });
    expect(await screen.findByText("0 hours")).toBeInTheDocument();
    expect(screen.getByText("1 hour")).toBeInTheDocument();
    expect(screen.getByText("Tier 1 – Recover First")).toBeInTheDocument();
    // The column header alone: neither target is missing.
    expect(screen.getAllByText("Missing")).toHaveLength(1);
  });

  it("shows a tier the metamodel does not know as it is recorded", async () => {
    show(true, { recovery_tier: "gold" });
    expect(await screen.findByText("gold")).toBeInTheDocument();
  });
});
