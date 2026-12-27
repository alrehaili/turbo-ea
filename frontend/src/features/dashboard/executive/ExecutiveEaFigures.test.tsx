import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", async () => (await import("@/test/apiMock")).apiClientModule());

import { setSemanticProfile } from "@/lib/semantics";
import { mockApi } from "@/test/apiMock";
import { renderWithProviders, userWith } from "@/test/render";
import type { ExecutiveEaIndicators } from "@/types";
import ExecutiveEaFigures from "./ExecutiveEaFigures";

const PATH = "/reports/executive/ea-indicators";
const none = { status: "not_available" as const, reason: "rule_not_ratified" as const, value: null };
const ANSWER: ExecutiveEaIndicators = {
  generated_at: "2026-12-27T09:00:00Z",
  restricted: false,
  strategic_coverage: { status: "ok", reason: null, value: 60, covered: 3, strategic: 5, type_unknown: 1 },
  digitalization: { status: "ok", reason: null, value: 3, with_project: 2, level_unknown: 1, rule_ratified: true },
  bypasses: { status: "ok", reason: null, value: 0, reached: 4, in_time: 1, undetermined: 2, rule_ratified: false },
  significant_gaps: none,
  overdue_exceptions: none,
};
const figure = (name: string) => within(screen.getByTestId(`ea-figure-${name}`));

beforeEach(() => {
  mockApi.reset();
  setSemanticProfile("govorg");
});
afterEach(() => setSemanticProfile("nora"));

describe("ExecutiveEaFigures", () => {
  it("tells a real zero from a figure without a ratified rule", async () => {
    mockApi.on("get", PATH, ANSWER);
    renderWithProviders(<ExecutiveEaFigures show={["bypasses", "significant_gaps", "overdue_exceptions"]} />, {
      user: userWith("reports.executive_dashboard"),
    });
    await screen.findByTestId("ea-figure-bypasses");
    expect(figure("bypasses").getByText("0")).toBeInTheDocument();
    expect(figure("bypasses").getByText("Proposed rule")).toBeInTheDocument();
    for (const name of ["significant_gaps", "overdue_exceptions"]) {
      expect(figure(name).getByText("Not available")).toBeInTheDocument();
      expect(figure(name).getByText(/threshold that the organization has not approved/)).toBeInTheDocument();
      expect(figure(name).queryByText("0")).toBeNull();
    }
    expect(screen.queryByTestId("ea-figure-digitalization")).toBeNull();
    // A link only to a report the reader may open.
    expect(figure("bypasses").getByRole("link")).toHaveAttribute("href", "/reports/executive-value");
    expect(figure("overdue_exceptions").queryByRole("link")).toBeNull();
  });

  it("links the coverage to its view and names what is behind the number", async () => {
    mockApi.on("get", PATH, { ...ANSWER, restricted: true });
    renderWithProviders(<ExecutiveEaFigures show={["strategic_coverage", "digitalization"]} />, {
      user: userWith("reports.ea_dashboard"),
    });
    await screen.findByTestId("ea-figure-strategic_coverage");
    expect(figure("strategic_coverage").getByText("60%")).toBeInTheDocument();
    expect(figure("strategic_coverage").getByText(/3 of 5 strategic capabilities/)).toBeInTheDocument();
    expect(figure("strategic_coverage").getByRole("link")).toHaveAttribute("href", "/reports/strategy-cascade?view=capabilities");
    expect(figure("digitalization").queryByText("Proposed rule")).toBeNull();
    expect(screen.getByText(/your role cannot see them/)).toBeInTheDocument();
  });

  it("asks for nothing on another metamodel", () => {
    setSemanticProfile("nora");
    renderWithProviders(<ExecutiveEaFigures show={["bypasses"]} />);
    expect(screen.queryByTestId("ea-figures")).toBeNull();
    expect(mockApi.calls).toHaveLength(0);
  });

  it("says why the figures cannot be shown", async () => {
    mockApi.fail("get", PATH, 403, "Not enough permissions");
    renderWithProviders(<ExecutiveEaFigures show={["bypasses"]} />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByTestId("ea-figure-bypasses")).toBeNull();
  });
});
