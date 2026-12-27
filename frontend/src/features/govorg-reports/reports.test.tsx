import type { ReactElement } from "react";
import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));
vi.mock("@/features/reports/ReportShell", () => import("@/test/govorgReports").then((m) => m.reportShellModule()));
vi.mock("@/features/reports/MetricCard", () => import("@/test/govorgReports").then((m) => m.metricCardModule()));

import { setSemanticProfile } from "@/lib/semantics";
import { mockApi } from "@/test/apiMock";
import { exported, frame, metrics, payload, serveReport, tables, withGovorgMetamodel } from "@/test/govorgReports";
import { renderWithProviders, userWith } from "@/test/render";
import AiReadinessReport from "./AiReadinessReport";
import ApplicationOverlapReport from "./ApplicationOverlapReport";
import ArchitectureChangesReport from "./ArchitectureChangesReport";
import CapabilityCoverageReport from "./CapabilityCoverageReport";
import CloudReuseReport from "./CloudReuseReport";
import DataModelTraceReport from "./DataModelTraceReport";
import DataOwnershipGovorgReport from "./DataOwnershipGovorgReport";
import DgaEvidenceReport from "./DgaEvidenceReport";
import ExecutiveValueReport from "./ExecutiveValueReport";
import InfrastructureConcentrationReport from "./InfrastructureConcentrationReport";
import IntegrationLandscapeReport from "./IntegrationLandscapeReport";
import InventoryReadinessReport from "./InventoryReadinessReport";
import MandateCoverageReport from "./MandateCoverageReport";
import OpenSourceReport from "./OpenSourceReport";
import ReplacementsSection from "./ReplacementsSection";
import SecurityAlignmentReport from "./SecurityAlignmentReport";
import ServiceDigitizationReport from "./ServiceDigitizationReport";
import StrategicCoverageView from "./StrategicCoverageView";
import StrategyContributionReport from "./StrategyContributionReport";
import StructureViewReport from "./StructureViewReport";
import TechnologyExposureReport from "./TechnologyExposureReport";
import TimeRationalizationReport from "./TimeRationalizationReport";

type Name = Parameters<typeof serveReport>[0];
const REPORTS: [Name, ReactElement][] = [
  ["ai-readiness", <AiReadinessReport />],
  ["application-overlap", <ApplicationOverlapReport />],
  ["changes", <ArchitectureChangesReport />],
  ["capabilities", <CapabilityCoverageReport />],
  ["cloud", <CloudReuseReport />],
  ["data-model-trace", <DataModelTraceReport />],
  ["data-ownership", <DataOwnershipGovorgReport />],
  ["dga-evidence", <DgaEvidenceReport />],
  ["executive-value", <ExecutiveValueReport />],
  ["infrastructure-concentration", <InfrastructureConcentrationReport />],
  ["integration", <IntegrationLandscapeReport />],
  ["inventory-readiness", <InventoryReadinessReport />],
  ["mandates", <MandateCoverageReport />],
  ["open-source", <OpenSourceReport />],
  ["replacements", <ReplacementsSection />],
  ["security-alignment", <SecurityAlignmentReport />],
  ["digitization", <ServiceDigitizationReport />],
  ["strategy-contribution", <StrategyContributionReport />],
  ["strategic-coverage", <StrategicCoverageView toolbar={null} />],
  ["technology-exposure", <TechnologyExposureReport />],
  ["time", <TimeRationalizationReport />],
  ["views/journeys", <StructureViewReport view="journeys" />],
  ["views/mandates", <StructureViewReport view="mandates" />],
  ["views/hosting", <StructureViewReport view="hosting" />],
  ["views/security", <StructureViewReport view="security" />],
  ["views/modules", <StructureViewReport view="modules" />],
  ["views/circuits", <StructureViewReport view="circuits" />],
];

beforeEach(() => {
  mockApi.reset();
  mockApi.on("get", "/metamodel/categories", []);
  withGovorgMetamodel();
  setSemanticProfile("govorg");
  frame.build = undefined;
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T09:00:00Z") });
});
afterEach(() => {
  vi.useRealTimers();
  setSemanticProfile("nora");
});

describe("GovOrg reports", () => {
  it.each(REPORTS)("%s shows and exports what the server answered", async (name, ui) => {
    serveReport(name, { ...payload(name), restricted: true });
    renderWithProviders(ui, { user: userWith("assessments.view") });
    // A reader who does not see every card is told so.
    expect(await screen.findByText(/your role cannot see them/)).toBeInTheDocument();
    expect({ metrics: metrics(), tables: tables(), exported: exported() }).toMatchSnapshot();
  });

  it.each(REPORTS)("%s says why it cannot be shown", async (name, ui) => {
    mockApi.fail("get", new RegExp(`^/reports/govorg/${name}`), 403, "Not enough permissions");
    renderWithProviders(ui, { user: userWith("assessments.view") });
    expect(await screen.findByRole("alert")).toHaveTextContent(`GET /reports/govorg/${name}`);
    expect(tables()).toEqual([]);
    expect(frame.build).toBeUndefined();
  });

  it("asks for nothing on another metamodel", () => {
    setSemanticProfile("nora");
    renderWithProviders(<MandateCoverageReport />);
    expect(mockApi.calls).toHaveLength(0);
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });
});

describe("Capability coverage: what is an application?", () => {
  it("lists modules apart, and an application behind one with its path", async () => {
    const answer = payload("capabilities");
    const card = (name: string, type: string) => ({ id: name, name, type });
    const [first] = answer.capabilities;
    const steps = [
      { relation: "x", reverse: true, card: card("Module", "ApplicationModule") },
      { relation: "y", reverse: true, card: card("Behind", "Application") },
    ];
    serveReport("capabilities", {
      ...answer,
      capabilities: [
        {
          ...first,
          applications: [card("Direct", "Application")],
          applications_through_parts: [{ ...card("Behind", "Application"), path: { start: card(first.name, first.type), steps } }],
          parts: [card("Module", "ApplicationModule")],
        },
      ],
      summary: { ...answer.summary, applications: 1 },
    });
    renderWithProviders(<CapabilityCoverageReport />, { user: userWith("assessments.view") });
    await screen.findByRole("link", { name: "Direct" });
    const row = tables()[0][1];
    expect(row[4]).toMatch(/^Direct, Behind/);
    expect(row[5]).toBe("Module");
    expect(JSON.stringify(exported())).toContain("Direct, Behind (indirect:");
    expect(metrics()).toContain("Supporting applications: 1 (Each counted once; modules and functions are not applications)");
  });
});

describe("Mandate coverage: is a mandate assessed?", () => {
  const answer = payload("mandates") as { mandates: object[]; summary: object };
  const serve = (over: object, assessment: string | null, summary: object) =>
    serveReport("mandates", {
      ...answer,
      ...over,
      mandates: answer.mandates.slice(0, 1).map((row) => ({ ...row, assessment })),
      summary: { ...answer.summary, ...summary },
    });

  it("never shows a mandate without an assessment, or with an open one, as assessed", async () => {
    serve({ sees_assessments: true }, "partially_assessed", {
      eligible: 4,
      assessed: 1,
      partially_assessed: 2,
      not_assessed: 1,
      assessment_pct: 25,
    });
    renderWithProviders(<MandateCoverageReport />, { user: userWith("assessments.view") });
    expect(await screen.findByText(/Structural coverage/i, { selector: "li" })).toBeInTheDocument();
    const shown = JSON.stringify({ metrics: metrics(), tables: tables() });
    expect(shown).toContain("25%");
    expect(shown).toContain("Partially assessed");
    expect(JSON.stringify(tables())).not.toMatch(/"Assessed"/);
  });

  it("says that the assessments are hidden, not that there are none", async () => {
    serve({ sees_assessments: false }, null, {
      assessed: null,
      partially_assessed: null,
      not_assessed: null,
      assessment_pct: null,
    });
    renderWithProviders(<MandateCoverageReport />, { user: userWith() });
    await screen.findByText(/Structural coverage/i, { selector: "li" });
    expect(JSON.stringify(metrics())).toContain("Not shown to you");
    expect(JSON.stringify(tables())).toContain("Not shown to you");
    // Once: the effectiveness, which nobody measures yet.
    expect(JSON.stringify(tables()).match(/Not assessed/g)).toHaveLength(1);
  });
});
