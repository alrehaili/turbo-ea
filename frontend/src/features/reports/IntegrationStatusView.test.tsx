/** Integration Hub: last attempt vs last success and per-source health (fix plan Part 10). */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within } from "@testing-library/react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));

import { mockApi } from "@/test/apiMock";
import { renderWithProviders } from "@/test/render";
import IntegrationStatusView from "./IntegrationStatusView";

const row = (over: Record<string, unknown>) => ({
  id: "c",
  name: "Source",
  source_type: "servicenow",
  is_active: true,
  health: "healthy",
  last_sync_at: "2026-12-06T10:00:00Z",
  last_sync_status: "completed",
  last_error: null,
  last_success_at: "2026-12-06T10:00:00Z",
  days_since_sync: 1,
  is_stale: false,
  mapped_cards: 4,
  pending_changes: 0,
  ...over,
});

beforeEach(() => mockApi.reset());

describe("IntegrationStatusView", () => {
  it("shows each source's health, keeping a failed attempt apart from the last success", async () => {
    mockApi.on("get", "/reports/integration-status", {
      summary: { connections: 3, stale_connections: 1, stale_after_days: 7, pending_changes: 2,
        mapped_cards: 4 },
      connections: [
        row({ id: "a", name: "Alpha", health: "failed", last_sync_status: "failed",
          last_error: "timeout" }),
        row({ id: "b", name: "Beta", health: "never_synced", last_sync_at: null,
          last_sync_status: null, last_success_at: null, days_since_sync: null, is_stale: true }),
        row({ id: "g", name: "Gamma", pending_changes: 2 }),
      ],
    });
    renderWithProviders(<IntegrationStatusView />);
    const alpha = (await screen.findByText("Alpha")).closest("tr")!;
    expect(within(alpha).getByText("Last attempt failed")).toBeInTheDocument();
    expect(within(alpha).getByText("Failed")).toBeInTheDocument();
    const beta = screen.getByText("Beta").closest("tr")!;
    expect(within(beta).getByText("Never synced")).toBeInTheDocument();
    expect(within(beta).getAllByText("Never")).toHaveLength(2);
    const gamma = screen.getByText("Gamma").closest("tr")!;
    expect(within(gamma).getByText("Healthy")).toBeInTheDocument();
    expect(within(gamma).getByText("2")).toBeInTheDocument();
    expect(screen.getByText(/older than its expected sync interval \(7 days/)).toBeInTheDocument();
  });

  it("says when nothing is configured", async () => {
    mockApi.on("get", "/reports/integration-status", {
      summary: { connections: 0, stale_connections: 0, pending_changes: 0, mapped_cards: 0 },
      connections: [],
    });
    renderWithProviders(<IntegrationStatusView />);
    expect(await screen.findByText(/No integrations configured/)).toBeInTheDocument();
  });

  it("reports a failed load", async () => {
    mockApi.fail("get", "/reports/integration-status", 500);
    renderWithProviders(<IntegrationStatusView />);
    expect(
      await screen.findByText("The integration status could not be loaded."),
    ).toBeInTheDocument();
  });
});
