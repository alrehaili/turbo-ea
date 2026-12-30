import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));
const profile = vi.hoisted(() => ({ value: "govorg" }));
vi.mock("@/hooks/useFrameworkProfile", () => ({
  useFrameworkProfile: () => ({ profile: profile.value, profileLoaded: true, invalidateProfile: () => {} }),
}));

import { renderWithProviders, userWith } from "@/test/render";
import { hookState } from "@/test/hooks";
import type { CardType } from "@/types";
import ReportCatalogPage from "./ReportCatalogPage";

const reports = () =>
  screen.queryAllByRole("link").map((a) => a.getAttribute("href")).filter((h) => h?.startsWith("/reports/"));

beforeEach(() => {
  profile.value = "govorg";
  hookState.metamodel.types = [];
});

describe("ReportCatalogPage", () => {
  it("lists the reports of the active metamodel by domain", () => {
    renderWithProviders(<ReportCatalogPage />);
    const change = screen.getByRole("heading", { name: "Change & Roadmaps" }).closest("section")!;
    expect(within(change).getByRole("link", { name: /Gap Analysis/ })).toHaveAttribute("href", "/reports/gap-analysis");
    expect(reports()).toContain("/reports/data-model-trace");
    expect(reports()).not.toContain("/reports/data-domain");
  });

  it("leaves out what another metamodel alone can show", () => {
    profile.value = "togaf";
    renderWithProviders(<ReportCatalogPage />);
    expect(reports()).toContain("/reports/data-domain");
    expect(reports()).not.toContain("/reports/data-model-trace");
  });

  it("leaves out a report about inactive building blocks once the metamodel is loaded", async () => {
    // Renders again in place, so what the page remembers between renders is kept.
    function Again() {
      const [, setCount] = useState(0);
      return (
        <>
          <button onClick={() => setCount((n) => n + 1)}>again</button>
          <ReportCatalogPage />
        </>
      );
    }
    const { user } = renderWithProviders(<Again />);
    expect(reports()).toContain("/reports/ai-readiness");
    hookState.metamodel.types = [{ key: "Application" } as CardType];
    await user.click(screen.getByRole("button", { name: "again" }));
    expect(reports()).not.toContain("/reports/ai-readiness");
    expect(reports()).toContain("/reports/application-overlap");
  });

  it("finds a report by the question it answers", async () => {
    const { user } = renderWithProviders(<ReportCatalogPage />);
    await user.type(screen.getByRole("textbox", { name: "Search by name or question…" }), "lose at once");
    expect(reports()).toEqual(["/reports/infrastructure-concentration"]);
    expect(screen.getByRole("status")).toHaveTextContent("1 report");
    await user.type(screen.getByRole("textbox", { name: "Search by name or question…" }), " zzz");
    expect(screen.getByText("No report matches.")).toBeInTheDocument();
  });

  it("narrows to one purpose", async () => {
    const { user } = renderWithProviders(<ReportCatalogPage />);
    await user.click(screen.getByRole("combobox", { name: "Purpose" }));
    await user.click(screen.getByRole("option", { name: "Executive" }));
    expect(reports()).toContain("/reports/kpi-scorecard");
    expect(reports()).not.toContain("/reports/matrix");
  });

  it("does not offer a report the user may not open", () => {
    renderWithProviders(<ReportCatalogPage />, { user: userWith("reports.ea_dashboard", "inventory.view") });
    expect(reports()).toContain("/reports/strategic-house");
    expect(reports()).not.toContain("/reports/cost");
    expect(reports()).not.toContain("/reports/dga-evidence");
  });
});
