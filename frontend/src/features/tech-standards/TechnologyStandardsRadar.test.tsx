import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import type { User } from "@/types";

const get = vi.fn();
vi.mock("@/api/client", () => ({
  api: { get: (path: string) => get(path), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock("./TechRadarPolar", () => ({ default: () => null }));

import { AuthProvider } from "@/hooks/AuthContext";
import TechnologyStandardsRadar from "./TechnologyStandardsRadar";

const radar = {
  categories: [],
  statuses: [],
  matrix: {},
  summary: { total: 0, by_status: {}, open_exceptions: 0 },
};
const emptySummary = { violations: 0, waived: 0, sunset_standards: 0, prohibited_standards: 0 };

function serve(scan: unknown) {
  get.mockImplementation((path: string) => {
    if (path === "/tech-standards/radar") return Promise.resolve(radar);
    if (path === "/tech-standards/exceptions") return Promise.resolve([]);
    if (path === "/tech-standards/compliance-scan") return Promise.resolve(scan);
    return Promise.resolve([]);
  });
}

async function openCompliance() {
  const user: User = {
    id: "u1",
    email: "u@test",
    display_name: "U",
    role: "member",
    is_active: true,
    permissions: { "tech_standards.view": true },
  };
  render(
    <MemoryRouter>
      <AuthProvider user={user} refreshUser={vi.fn()}>
        <TechnologyStandardsRadar />
      </AuthProvider>
    </MemoryRouter>,
  );
  await userEvent.click(await screen.findByRole("tab", { name: /Compliance/ }));
}

beforeEach(() => get.mockReset());

describe("TechnologyStandardsRadar — Compliance tab (assessment F11)", () => {
  it("says 'not assessed' and why, instead of a reassuring zero", async () => {
    serve({
      summary: emptySummary,
      violations: [],
      assessment: { status: "unavailable", reason: { code: "no_governed_category" } },
    });
    await openCompliance();
    expect(await screen.findByTestId("compliance-unassessed")).toHaveTextContent(
      "No technology standard references a category yet",
    );
    expect(screen.getByText("Not assessed")).toBeInTheDocument();
    expect(screen.getByText("Nothing was assessed, so no violations can be reported.")).toBeInTheDocument();
    expect(screen.queryByText("Violations: 0")).not.toBeInTheDocument();
    expect(screen.queryByText("No standards violations detected.")).not.toBeInTheDocument();
  });

  it("shows an assessed zero with its coverage", async () => {
    serve({
      summary: emptySummary,
      violations: [],
      assessment: { status: "ok", assessed: 4, population: 10, coverage_pct: 40 },
    });
    await openCompliance();
    expect(await screen.findByTestId("compliance-coverage")).toHaveTextContent("Assessed: 4 of 10 (40%)");
    expect(screen.getByText("Violations: 0")).toBeInTheDocument();
    expect(screen.getByText("No standards violations detected.")).toBeInTheDocument();
    expect(screen.queryByTestId("compliance-unassessed")).not.toBeInTheDocument();
  });

  it("keeps the previous presentation for a server without the assessment block", async () => {
    serve({ summary: emptySummary, violations: [] });
    await openCompliance();
    expect(await screen.findByText("Violations: 0")).toBeInTheDocument();
    expect(screen.queryByTestId("compliance-coverage")).not.toBeInTheDocument();
    expect(screen.queryByTestId("compliance-unassessed")).not.toBeInTheDocument();
  });
});
