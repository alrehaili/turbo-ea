/** Gate, strategic coverage, candidates and domains: what the reader is told. */
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", async () => (await import("@/test/apiMock")).apiClientModule());
vi.mock("@/hooks/useMetamodel", async () => (await import("@/test/hooks")).useMetamodelModule());
vi.mock("@/features/reports/ReportShell", async () => (await import("@/test/govorgReports")).reportShellModule());
vi.mock("@/features/reports/MetricCard", async () => (await import("@/test/govorgReports")).metricCardModule());

import { setSemanticProfile } from "@/lib/semantics";
import { mockApi } from "@/test/apiMock";
import { exported, frame, metrics, payload, say, serveReport, tables, withGovorgMetamodel } from "@/test/govorgReports";
import { renderWithProviders } from "@/test/render";
import ArchitectureChangesReport from "./ArchitectureChangesReport";
import ExecutiveValueReport from "./ExecutiveValueReport";
import ServiceDigitizationReport from "./ServiceDigitizationReport";
import StrategyContributionReport from "./StrategyContributionReport";
import type { GateState } from "./types";

beforeEach(() => {
  mockApi.reset();
  mockApi.on("get", "/metamodel/categories", []);
  withGovorgMetamodel();
  setSemanticProfile("govorg");
  frame.build = undefined;
});
afterEach(() => setSemanticProfile("nora"));

/** The first column of the table that has this heading. */
const listed = (heading: string) => {
  const found = tables().find((rows) => rows[0].includes(heading));
  return (found ?? []).slice(1).map((row) => row[0]);
};

describe("EA Value: the mandatory review", () => {
  const states = (counts: Partial<Record<GateState, number>>, ratified = false) => {
    const answer = payload("executive-value");
    const [one, two] = answer.projects;
    return {
      ...answer,
      projects: [
        { ...one, gate: "bypassed", conditions: null },
        { ...two, gate: "approved", conditions: { text: "Name a data owner", as_of: "2026-02-01" } },
      ],
      gate: {
        ...answer.gate,
        states: { ...answer.gate.states, undetermined: 0, ...counts },
        reached: 2,
        in_time: 1,
        compliance_pct: 50,
        confirmed_bypass: 1,
        rule_ratified: ratified,
      },
    };
  };

  it("narrows the projects to one state and back, and says the rule is proposed", async () => {
    serveReport("executive-value", states({ bypassed: 1, approved: 1 }));
    renderWithProviders(<ExecutiveValueReport />);
    const user = userEvent.setup();
    const chip = await screen.findByRole("button", { name: `${say("gate.state.bypassed")}: 1` });
    expect(screen.getByText(say("rule.proposed"))).toBeInTheDocument();
    expect(metrics()).toContain(`${say("gate.compliance")}: 50% (${say("ofTotal", { part: 1, total: 2 })})`);
    expect(listed(say("gate.gate"))).toHaveLength(2);
    // A state without a project is not offered.
    expect(screen.queryByRole("button", { name: new RegExp(`^${say("gate.state.exempt")}`) })).toBeNull();

    await user.click(chip);
    expect(listed(say("gate.gate"))).toEqual([payload("executive-value").projects[0].name]);
    expect(chip).toHaveAttribute("aria-pressed", "true");
    // The file holds every project, whatever is shown.
    expect(exported()[say("value.projects")]).toHaveLength(3);
    await user.click(chip);
    expect(listed(say("gate.gate"))).toHaveLength(2);
  });

  it("shows the conditions as written, without a claim that they are met", async () => {
    serveReport("executive-value", states({ bypassed: 1, approved: 1 }, true));
    renderWithProviders(<ExecutiveValueReport />);
    expect(await screen.findByText(/Name a data owner/)).toBeInTheDocument();
    expect(screen.getByText(say("gate.conditionsNote"))).toBeInTheDocument();
    expect(screen.queryByText(say("rule.proposed"))).toBeNull();
  });
});

describe("EA Value: what the board decided", () => {
  const FIGURES = {
    due: 4, closed: 2, closed_on_time: 1, timed: 3, overdue: 1, awaiting_verification: 1,
    waived: 2, closed_early: 1, not_yet_due: 1, total: 8, closure_pct: 50, not_tracked: 1,
  };
  const answer = () => {
    const d = payload("executive-value");
    const [one, two] = d.projects;
    return {
      ...d,
      projects: [
        { ...one, review: "governed", outcome: "conditional", approval: "valid", condition_work: FIGURES, warnings: ["condition_overdue"] },
        { ...two, review: "predates", outcome: "predates", gate: "predates", predates: true },
      ],
      governance: { ...d.governance, required: 1, on_time: 1, on_time_pct: 100, predates: 1, undetermined: 0 },
      conditions: FIGURES,
    };
  };

  it("counts closed conditions of those due, and waived ones apart", async () => {
    serveReport("executive-value", answer());
    renderWithProviders(<ExecutiveValueReport />);
    await screen.findByText(say("value.conditions"));
    expect(metrics()).toEqual(
      expect.arrayContaining([
        `${say("value.conditionsClosed")}: 50% (${say("ofTotal", { part: 2, total: 4 })})`,
        `${say("value.conditionsOnTime")}: 1 (${say("ofTotal", { part: 1, total: 3 })})`,
        `${say("value.conditionsWaived")}: 2 (${say("value.conditionsWaivedHelp")})`,
        `${say("value.conditionsNotTracked")}: 1`,
      ]),
    );
    const [, first] = exported()[say("value.projects")];
    expect(first).toContain(say("value.conditionWork", { closed: 3, total: 8, overdue: 1, waived: 2 }));
    expect(first).toContain(say("warning.condition_overdue"));
    expect(first).toContain(say("gate.approval.valid"));
  });

  it("keeps a project older than governance out of the rate and gives it no timing", async () => {
    serveReport("executive-value", answer());
    renderWithProviders(<ExecutiveValueReport />);
    await screen.findByText(say("value.conditions"));
    expect(metrics()).toEqual(
      expect.arrayContaining([
        `${say("value.onTime")}: 100% (${say("ofTotal", { part: 1, total: 1 })})`,
        `${say("gate.state.predates")}: 1 (${say("value.predatesHelp")})`,
      ]),
    );
    const older = exported()[say("value.projects")][2];
    expect(older).toContain(say("value.outcome.predates"));
    expect(older).toContain("—");
  });

  it("says nothing about conditions when none were recorded", async () => {
    serveReport("executive-value");
    renderWithProviders(<ExecutiveValueReport />);
    await screen.findAllByRole("table");
    expect(screen.queryByText(say("value.conditions"))).toBeNull();
    expect(metrics().some((m) => m.startsWith(say("gate.state.predates")))).toBe(false);
  });
});

describe("Strategy Contribution: read from the capabilities", () => {
  it("switches the view, keeps it in the address and filters by type", async () => {
    serveReport("strategy-contribution");
    serveReport("strategic-coverage");
    renderWithProviders(<StrategyContributionReport />);
    const user = userEvent.setup();
    await screen.findAllByRole("table");
    expect(mockApi.calls.some((c) => c.path.includes("strategic-coverage"))).toBe(false);
    await user.click(screen.getByRole("button", { name: say("strategy.byCapability") }));
    await screen.findByText(say("coverageView.byUnit"));
    const all = payload("strategic-coverage").capabilities;
    expect(listed(say("coverageView.coverage"))).toHaveLength(all.length);
    const strategic = all.filter((c) => c.capability_type === "strategic");
    await user.click(screen.getByRole("button", { name: new RegExp(`^strategic: ${strategic.length}$`, "i") }));
    expect(listed(say("coverageView.coverage"))).toEqual(strategic.map((c) => c.name));
  });

  it("names the whole path of an indirect link", async () => {
    const answer = payload("strategic-coverage");
    const card = (name: string) => ({ id: name, name, type: "Project" });
    serveReport("strategic-coverage", {
      ...answer,
      capabilities: [
        {
          ...answer.capabilities[0],
          class: "indirect",
          objectives: [],
          paths: [{ through: card("Issue"), project: card("Renewal"), objective: card("Goal") }],
        },
      ],
    });
    renderWithProviders(<StrategyContributionReport />, { route: "/?view=capabilities" });
    expect(await screen.findByText(say("coverageView.byUnit"))).toBeInTheDocument();
    expect(exported()[say("coverageView.capabilities")][1]).toContain("Issue → Renewal → Goal");
    expect(screen.getByRole("link", { name: "Renewal" })).toBeInTheDocument();
  });
});

describe("Digitization: candidates", () => {
  it("names the projects with what they recorded and keeps an unknown apart", async () => {
    const answer = payload("digitization");
    const project = {
      id: "p",
      name: "Digital handling",
      type: "Project",
      through: null,
      action: "enhancesModifies",
      delivery_status: null,
      status: "approved",
      end_date: null,
    };
    serveReport("digitization", {
      ...answer,
      candidates: [
        { ...answer.candidates[0], name: "Handle complaints", direct: [project], indirect: [], eligibility: "not_recorded" },
        {
          ...answer.candidates[0],
          id: "second",
          name: "Complain",
          direct: [],
          indirect: [{ ...project, through: { id: "h", name: "Handle complaints", type: "BusinessProcess" } }],
        },
      ],
    });
    renderWithProviders(<ServiceDigitizationReport />);
    expect(await screen.findByText(say("rule.proposed"))).toBeInTheDocument();
    const [, first, second] = exported()[say("digital.candidates")];
    expect(first).toContain(say("digital.eligible.not_recorded"));
    expect(first).toContain(say("digital.noProject"));
    expect(first.join()).toContain(`${say("change.scope.not_stated")} · ${say("change.reason.undated")}`);
    expect(second.join()).toContain(say("strategy.through", { name: "Handle complaints" }));
  });
});

describe("Architecture changes: by domain", () => {
  it("adds up, says that an empty domain has no target, and filters", async () => {
    serveReport("changes");
    renderWithProviders(<ArchitectureChangesReport />);
    const user = userEvent.setup();
    await screen.findByText(say("change.byDomain"));
    const answer = payload("changes");
    const rows = exported()[say("change.byDomain")].slice(1);
    // In the order of the layers.
    expect(rows[0][0]).toBe("Strategy");
    expect(rows).toHaveLength(answer.domains.length);
    const total = rows.reduce((sum, row) => sum + (Number(row[1]) || 0), 0);
    expect(total).toBe(answer.summary.changes);
    const empty = answer.domains.filter((d) => !d.target_recorded).length;
    expect(empty).toBeGreaterThan(0);
    expect(rows.filter((row) => row[1] === say("change.noTarget"))).toHaveLength(empty);

    const [first] = answer.changes;
    const same = answer.changes.filter((c) => c.domain === first.domain);
    await user.click(screen.getByRole("button", { name: `${first.domain}: ${same.length}` }));
    expect(listed(say("change.usedBy"))).toEqual(same.map((c) => c.name));
  });
});
