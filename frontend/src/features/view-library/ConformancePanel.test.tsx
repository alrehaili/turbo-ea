/** Conformance of the active policy, per rule (fix plan Part 08). */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within } from "@testing-library/react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => {
  const app = {
    key: "Application",
    label: "Application",
    fields_schema: [{ section: "General", fields: [{ key: "costCenter", label: "Cost centre" }] }],
  };
  return {
    useMetamodel: () => ({
      types: [app],
      relationTypes: [],
      getType: (k: string) => (k === "Application" ? app : undefined),
    }),
  };
});

import { mockApi } from "@/test/apiMock";
import { renderWithProviders, userWith } from "@/test/render";
import ConformancePanel from "./ConformancePanel";

const rule = (over: Record<string, unknown>) => ({
  id: "r",
  card_type: "Application",
  kind: "owner",
  field: null,
  relation_type: null,
  max_age_days: null,
  card_type_built_in: true,
  status: "evaluated",
  reason: null,
  total: 4,
  passed: 3,
  failed: 1,
  ...over,
});

const REPORT = {
  policy: { version: 2, name: "Baseline", effective_from: null },
  assessed_at: "2026-12-07T10:00:00Z",
  rules: [
    rule({ id: "own" }),
    rule({ id: "d", kind: "required_field", field: "description" }),
    rule({ id: "u", kind: "required_field", field: "unknownField" }),
    rule({ id: "cc", kind: "required_field", field: "costCenter", total: 2, passed: 2 }),
    rule({ id: "x", card_type: "Agency", card_type_built_in: false, kind: "freshness",
      max_age_days: 90, total: 1, passed: 0 }),
    rule({ id: "na", card_type: "Nope", card_type_built_in: null, status: "not_applicable",
      reason: "card_type_absent" }),
  ],
};

beforeEach(() => {
  mockApi.reset();
  mockApi.on("get", "/conformance/report", REPORT);
});

describe("ConformancePanel", () => {
  it("shows each rule with its own denominator and no combined score", async () => {
    renderWithProviders(<ConformancePanel />);
    expect(await screen.findByText("Conformance — Baseline (policy v2)")).toBeInTheDocument();
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows).toHaveLength(6);
    expect(within(rows[0]).getByText("Has an owner (stakeholder)")).toBeInTheDocument();
    expect(within(rows[0]).getByText("3 of 4")).toBeInTheDocument();
    // Fields read by their label, never their key (found in the RTL check).
    expect(within(rows[1]).getByText("Description is filled")).toBeInTheDocument();
    expect(within(rows[2]).getByText("unknownField is filled")).toBeInTheDocument();
    expect(within(rows[3]).getByText("Cost centre is filled")).toBeInTheDocument();
    expect(within(rows[3]).getByText("2 of 2")).toBeInTheDocument();
    expect(within(rows[4]).getByText("Agency extension")).toBeInTheDocument();
    expect(within(rows[4]).getByText("Reviewed within 90 days")).toBeInTheDocument();
    expect(within(rows[5]).getByText("Not applicable — no such building block")).toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
  });

  it("scrolls the rule table inside its own box on a narrow screen", async () => {
    renderWithProviders(<ConformancePanel />);
    const table = await screen.findByRole("table");
    expect(getComputedStyle(table.parentElement as HTMLElement).overflowX).toBe("auto");
  });

  it("offers policy versions to metamodel admins only", async () => {
    const { unmount } = renderWithProviders(<ConformancePanel />);
    expect(await screen.findByRole("button", { name: "Policy versions" })).toBeInTheDocument();
    unmount();
    renderWithProviders(<ConformancePanel />, { user: userWith("reports.ea_dashboard") });
    await screen.findByText("Conformance — Baseline (policy v2)");
    expect(screen.queryByRole("button", { name: "Policy versions" })).not.toBeInTheDocument();
  });

  it("says when no policy is active", async () => {
    mockApi.fail("get", "/conformance/report", 404);
    renderWithProviders(<ConformancePanel />);
    expect(await screen.findByText("No conformance policy is active.")).toBeInTheDocument();
  });
});
