import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import type { ExecutiveGovernanceData, ExecutiveKpi, GovernanceDrilldown, User } from "@/types";

const useApiQuery = vi.fn();
vi.mock("@/hooks/useApiQuery", () => ({ useApiQuery: (path: string | null) => useApiQuery(path) }));

import { AuthProvider } from "@/hooks/AuthContext";
import ExecutiveGovernance from "./ExecutiveGovernance";

const compliance: ExecutiveKpi = {
  key: "GOV-03",
  slot: "governance",
  calculation_version: "GOV-03@1",
  temporal: "period",
  status: "ok",
  value: 84.2,
  unit: "percent",
  target: { status: "not_linked", decision: "D-26" },
  owner: { status: "not_linked", decision: "D-26" },
  previous: { status: "not_available", reason: "no_history", decision: "D-19" },
  period: "FY2026-Q3",
  as_of: "2026-10-25",
  freshness: null,
  confidence: "high",
  provenance: "recorded",
  completeness: { numerator: 5, denominator: 8, percentage: 62.5 },
  reason: null,
  drilldown: null,
  details: {},
};

/** GOV-05 as the KPI tile the page renders (linked target, previous period). */
const gov05Tile: ExecutiveKpi = {
  ...compliance,
  key: "GOV-05",
  calculation_version: "GOV-05@1",
  value: 40,
  confidence: "medium",
  target: { status: "ratified", value: 80, unit: "%", direction: "higherIsBetter", achieved: false },
  owner: { status: "ok", name: "EA Governance Office" },
  previous: { status: "ok", value: 30, period: "FY2026-Q2", verified: true },
  completeness: { numerator: 5, denominator: 10, percentage: 50 },
};

const data: ExecutiveGovernanceData = {
  generated_at: "2026-10-25T08:00:00Z",
  fiscal_year_start: 1,
  period: {
    key: "FY2026-Q3",
    fiscal_year: 2026,
    quarter: 3,
    start: "2026-07-01",
    end: "2026-09-30",
    as_of: "2026-09-30",
    is_current: false,
  },
  activity: {
    review_coverage: {
      status: "ok",
      value: 60,
      temporal: "current_state",
      population: 12,
      requiring_review: 5,
      review_completed: 3,
      awaiting_review: 2,
      review_in_progress: 1,
      exempt: 3,
      undetermined: 4,
      assessment_coverage: { assessed: 8, population: 12, percentage: 66.7 },
      basis: "approved_subject_review",
    },
    review_coverage_tile: {
      ...compliance,
      key: "GOV-01",
      calculation_version: "GOV-01@3",
      temporal: "current_state",
      period: null,
      value: 60,
      confidence: "low",
      completeness: { numerator: 8, denominator: 12, percentage: 66.7 },
    },
    adrs_signed: 3,
    arb: { approved: 2, rejected: 1, deferred: 4, dating: "latest_decision" },
    exceptions: {
      requested: 1,
      approved_active: 2,
      expired: 1,
      remediation_submitted: 3,
      remediated: 6,
      rejected: 0,
      withdrawn: 2,
      temporal: "current_state",
    },
  },
  effectiveness: {
    compliance,
    coverage: { status: "ok", assessed: 5, population: 8, percentage: 62.5 },
    exception_resolution: {
      status: "ok",
      value: 25,
      unit: "percent",
      eligible: 8,
      outcomes: {
        remediated_on_time: 2,
        remediated_late: 1,
        withdrawn: 2,
        rejected: 0,
        awaiting_verification: 1,
        expired_unresolved: 2,
      },
      not_recorded: 3,
      rejected_requests: 4,
      basis: "verified_by_expiry",
    },
    decision_implementation: {
      status: "ok",
      value: 40,
      unit: "percent",
      unit_of_count: "decisions",
      basis: "verified_by_original_deadline",
      eligible: 5,
      outcomes: {
        verified_on_time: 2,
        verified_late: 1,
        awaiting_verification: 1,
        in_progress: 0,
        no_plan: 1,
      },
      overdue_or_unverified: 2,
      revised_deadlines: { revised: 2, verified_within_revised: 1 },
      by_instrument: {
        adr: { eligible: 3, verified_on_time: 1 },
        arb: { eligible: 2, verified_on_time: 1 },
      },
      excluded: { no_deadline: 4 },
      planning_coverage: {
        temporal: "current_state",
        approved_decisions: 10,
        with_deadline: 6,
        with_actions: 7,
        planned: 5,
        without_deadline: 4,
        without_actions: 3,
        percentage: 50,
      },
    },
    decision_implementation_tile: gov05Tile,
    turnaround: {
      status: "ok",
      measure: "elapsed",
      unit: "calendar_days",
      instruments: {
        adr: {
          status: "ok",
          decisions: 3,
          median_days: 4.5,
          max_days: 12,
          not_recorded: 0,
          basis: "created_to_signed",
        },
        arb: {
          status: "not_available",
          reason: { code: "no_recorded_decisions" },
          decisions: 0,
          not_recorded: 2,
          basis: "created_to_first_decision",
        },
        exception: {
          status: "ok",
          decisions: 1,
          median_days: 2,
          max_days: 2,
          not_recorded: 5,
          basis: "requested_to_first_decision",
          not_recorded_temporal: "current_state",
        },
      },
      processing_time: {
        status: "ok",
        measure: "governance_controlled",
        unit: "calendar_days",
        instruments: {
          adr: {
            status: "not_available",
            reason: { code: "processing_not_computable" },
            decisions: 0,
            not_computable: { delay_unattributed: 3 },
          },
          arb: {
            status: "ok",
            decisions: 1,
            median_days: 1.5,
            max_days: 1.5,
            not_computable: { history_not_recorded: 2 },
          },
          exception: {
            status: "ok",
            decisions: 1,
            median_days: 2,
            max_days: 2,
            not_computable: {},
          },
        },
      },
      working_days: {
        status: "not_available",
        reason: { code: "decision_pending", decisions: ["D-38"], batch: "3.3" },
      },
    },
  },
  impact: {
    architecture_risks: {
      status: "ok",
      temporal: "current_state",
      as_of: "2026-10-25",
      basis: "explicit_governance_links",
      total: 6,
      open: 4,
      escalated: 2,
      mitigated: 1,
      by_record_type: { adr: 3, arb: 2, exception: 4, additive: false },
      linked_to_approved: { count: 5, additive: false },
      verified_reduction: {
        status: "not_available",
        reason: { code: "no_verification_rule", decisions: ["D-36", "D-42"] },
      },
    },
    architecture_risk_tile: {
      ...compliance,
      key: "RSK-01",
      calculation_version: "RSK-01@1",
      temporal: "current_state",
      period: null,
      value: 4,
      unit: "count",
      confidence: "medium",
      completeness: null,
      previous: { status: "ok", value: 7, period: "FY2026-Q2", verified: true },
    },
    governed_delivery: {
      status: "ok",
      temporal: "current_state",
      as_of: "2026-10-25",
      minimum_group_size: 5,
      interpretation: "association_not_causation",
      source: "initiative_status",
      groups: {
        governed: { initiatives: 7, in_flight: 6, reported: 6, reporting_coverage: 100, on_track_pct: 83.3, suppressed: false, states: {} },
        ungoverned: { initiatives: 3, in_flight: 3, reported: 3, reporting_coverage: 100, on_track_pct: null, suppressed: true, states: {} },
        exempt: { initiatives: 2, in_flight: 2, reported: 2, reporting_coverage: 100, on_track_pct: null, suppressed: true, states: {} },
        unknown: { initiatives: 4, in_flight: 4, reported: 1, reporting_coverage: 25, on_track_pct: null, suppressed: true, states: {} },
      },
      comparison: { status: "suppressed", minimum_group_size: 5, reason: { code: "group_below_minimum" } },
    },
    business_value: { status: "not_available", reason: { code: "later_phase", phase: 4 } },
  },
};

const drill: GovernanceDrilldown = {
  key: "GOV-03",
  status: "ok",
  assessed: 5,
  compliant: 4,
  rows: [
    {
      card_id: "c1",
      card_name: "Billing",
      card_type: "Application",
      standard_name: "Legacy SOAP",
      standard_status: "prohibited",
      via: "application",
      component_name: "OldMQ",
      path: "/cards/c1",
    },
  ],
};

function renderPage(permissions: Record<string, boolean> = {}) {
  const user: User = {
    id: "u1",
    email: "u@test",
    display_name: "U",
    role: "exec",
    is_active: true,
    permissions,
  };
  return render(
    <MemoryRouter>
      <AuthProvider user={user} refreshUser={vi.fn()}>
        <ExecutiveGovernance />
      </AuthProvider>
    </MemoryRouter>,
  );
}

const riskRows = [
  {
    id: "r1",
    reference: "R-000001",
    title: "Vendor lock-in",
    level: "high",
    status: "identified",
    escalated: true,
    path: "/grc/risks/r1",
    records: [
      {
        instrument: "adr",
        record_id: "a1",
        label: "ADR-001 — Event bus",
        status: "signed",
        approved: true,
        path: "/ea-delivery/adr/a1/preview",
        linked_at: null,
      },
    ],
    records_withheld: 1,
  },
];

function mockQueries(drilldown: GovernanceDrilldown | null = drill) {
  useApiQuery.mockImplementation((path: string | null) => {
    if (path && path.includes("RSK-01/drilldown")) {
      return { data: { rows: riskRows }, error: null, loading: false };
    }
    if (path && path.includes("/drilldown")) {
      return { data: drilldown, error: null, loading: false };
    }
    if (path && path.includes("/reports/executive/governance")) {
      return { data, error: null, loading: false };
    }
    return { data: null, error: null, loading: false };
  });
}

beforeEach(() => {
  useApiQuery.mockReset();
  mockQueries();
});

describe("ExecutiveGovernance (Batch 3.1)", () => {
  it("renders Activity, Effectiveness and Impact as three separate labelled sections", () => {
    renderPage();
    expect(screen.getByText("Activity")).toBeInTheDocument();
    expect(screen.getByText("Effectiveness")).toBeInTheDocument();
    expect(screen.getByText("Impact")).toBeInTheDocument();
  });

  it("labels compliance rule-based, shows coverage as a separate figure, and never says 'architecture compliance'", () => {
    renderPage();
    expect(screen.getByText("Technology standards compliance")).toBeInTheDocument();
    const coverage = screen.getByTestId("assessment-coverage");
    expect(coverage).toHaveTextContent("5 of 8");
    expect(coverage).toHaveTextContent("62.5%");
    // The compliance headline value is shown, not folded into coverage.
    expect(screen.getByText("84.2%")).toBeInTheDocument();
    expect(document.body.textContent?.toLowerCase()).not.toContain("architecture compliance");
  });

  it("counts deferred ARB reviews apart and labels the latest-decision-date basis", () => {
    renderPage();
    expect(screen.getByText("Deferred 4")).toBeInTheDocument();
    expect(screen.getByText("Approved 2")).toBeInTheDocument();
    expect(screen.getByText(/latest decision date/)).toBeInTheDocument();
    expect(screen.getByText(/Current state, not this period/)).toBeInTheDocument();
  });

  it("shows every unbuilt indicator as Not available with a reason, never a zero", () => {
    renderPage();
    expect(screen.getByText("Business value of governance")).toBeInTheDocument();
    expect(screen.getByText(/Arrives with the benefits register/)).toBeInTheDocument();
    expect(screen.getByText("Verified architecture-risk reduction")).toBeInTheDocument();
    // [FORK] Two indicators are still unbuilt: risk reduction and business value.
    expect(screen.getAllByText("Not available").length).toBeGreaterThanOrEqual(2);
  });

  it("shows RSK-01 as a current-state count with each risk once and the overlap labelled (D-42)", () => {
    renderPage();
    const breakdown = screen.getByTestId("rsk01-breakdown");
    expect(within(breakdown).getByTestId("rsk01-label")).toHaveTextContent(
      "Current state · an observed count from recorded governance links — not an enterprise risk inventory and not evidence of risk reduction",
    );
    expect(within(breakdown).getByTestId("rsk01-total")).toHaveTextContent(
      "Architecture-related risks (each counted once): 6",
    );
    expect(breakdown).toHaveTextContent("Escalated (executive rule): 2");
    const overlap = within(breakdown).getByTestId("rsk01-overlap");
    expect(overlap).toHaveTextContent("Decision records: 3 · Reviews: 2 · Exceptions: 4");
    expect(overlap).toHaveTextContent(/do not add up to the total/);
  });

  it("shows GOV-01 with every applicability group apart (D-37)", () => {
    renderPage();
    expect(screen.getByText("EA review coverage")).toBeInTheDocument();
    const b = screen.getByTestId("gov01-breakdown");
    expect(b).toHaveTextContent("Requiring review: 5");
    expect(b).toHaveTextContent("Review completed: 3");
    expect(b).toHaveTextContent("Awaiting review: 2 (review in progress: 1)");
    expect(within(b).getByTestId("gov01-exempt")).toHaveTextContent("Exempt (assessed not required): 3");
    expect(within(b).getByTestId("gov01-undetermined")).toHaveTextContent("Applicability undetermined: 4");
    expect(within(b).queryByTestId("gov01-cancelled")).toBeNull();
    expect(b).toHaveTextContent("Assessment coverage: 8 of 12 initiatives (66.7%)");
  });

  it("compares only governed and ungoverned, suppresses small groups and says association", () => {
    renderPage();
    const card = screen.getByTestId("gov09-delivery");
    expect(within(card).getByTestId("gov09-governed")).toHaveTextContent("On track among those reporting: 83.3%");
    expect(within(card).getByTestId("gov09-ungoverned")).toHaveTextContent("Rate not shown: fewer than 5 reported");
    expect(within(card).getByTestId("gov09-exempt")).toHaveTextContent("Shown for context; not compared.");
    expect(within(card).getByTestId("gov09-unknown")).toHaveTextContent("Reporting: 1 of 4 (25%)");
    const cmp = within(card).getByTestId("gov09-comparison");
    expect(cmp).toHaveTextContent(/No comparison: each compared group needs at least 5/);
    expect(cmp).toHaveTextContent(/association, not causation/);
  });

  it("shows projects older than governance apart, and decisions entered afterwards as not timed", () => {
    const later = structuredClone(data);
    const coverage = later.activity.review_coverage as { predates?: number };
    coverage.predates = 2;
    later.activity.arb.conditional = 3;
    later.effectiveness.decision_implementation.excluded.recorded_later = 1;
    useApiQuery.mockImplementation((path: string | null) =>
      path && path.includes("/reports/executive/governance")
        ? { data: later, error: null, loading: false }
        : { data: null, error: null, loading: false },
    );
    renderPage();
    expect(screen.getByTestId("gov01-predates")).toHaveTextContent("Started before governance applied, not counted: 2");
    expect(screen.getByText("Approved with conditions 3")).toBeInTheDocument();
    expect(screen.getByTestId("gov05-recorded-later")).toHaveTextContent("not timed: 1");
  });

  it("does not mention them where there are none", () => {
    renderPage();
    for (const id of ["gov01-predates", "gov05-recorded-later", "gov09-predates"]) expect(screen.queryByTestId(id)).toBeNull();
    expect(screen.queryByText(/Approved with conditions/)).toBeNull();
  });

  it("does not request the GOV-01 drill-down without a review permission", () => {
    renderPage();
    expect(screen.queryByTestId("gov01-drilldown")).toBeNull();
    expect(useApiQuery).not.toHaveBeenCalledWith("/reports/executive/kpi/GOV-01/drilldown", expect.anything());
  });

  it("keeps verified risk reduction Not available", () => {
    renderPage();
    expect(screen.getByText("Verified architecture-risk reduction")).toBeInTheDocument();
    expect(screen.getByText(/No approved rule verifies risk reduction/)).toBeInTheDocument();
  });

  it("lists the architecture-related risks only with the risks permission", () => {
    renderPage({ "risks.view": true });
    const table = screen.getByTestId("rsk01-drilldown");
    expect(table).toHaveTextContent("R-000001 — Vendor lock-in");
    expect(table).toHaveTextContent("ADR-001 — Event bus");
    expect(table).toHaveTextContent("Linked records you cannot open: 1");
  });

  it("does not request the risk drill-down without the risks permission", () => {
    renderPage();
    expect(screen.queryByTestId("rsk01-drilldown")).toBeNull();
    expect(useApiQuery).not.toHaveBeenCalledWith("/reports/executive/kpi/RSK-01/drilldown");
  });

  it("shows GOV-05 as independently verified implementation by the original deadline (D-41)", () => {
    renderPage();
    expect(screen.getByText("Decision implementation")).toBeInTheDocument();
    expect(screen.getByText("40%")).toBeInTheDocument();
    const card = screen.getByTestId("gov05-implementation");
    expect(card).toHaveTextContent(/Decisions due in this period: 5/);
    expect(within(card).getByTestId("gov05-verified_on_time")).toHaveTextContent(
      "Verified by the original deadline: 2",
    );
    expect(within(card).getByTestId("gov05-verified_late")).toHaveTextContent(
      "Verified after the original deadline: 1",
    );
    expect(within(card).getByTestId("gov05-no_plan")).toHaveTextContent("No actions (no plan): 1");
    expect(within(card).getByTestId("gov05-revised")).toHaveTextContent(
      "Deadlines revised: 2 · verified within the revised deadline: 1",
    );
  });

  it("discloses decisions without a deadline and the planning coverage beside GOV-05", () => {
    renderPage();
    const coverage = screen.getByTestId("gov05-coverage");
    expect(coverage).toHaveTextContent("5 of 10 approved decisions (50%)");
    expect(within(coverage).getByTestId("gov05-excluded")).toHaveTextContent(
      "Approved decisions without a deadline (outside the rate): 4",
    );
    expect(coverage).toHaveTextContent("Approved decisions without actions: 3");
  });

  it("shows the GOV-05 target from its linked KPI card and the verified previous period", () => {
    renderPage();
    // The ratified target and the previous period's verified value (D-26, D-19).
    expect(screen.getAllByText(/80/).length).toBeGreaterThan(0);
    expect(screen.getByText(/30%/)).toBeInTheDocument();
    expect(screen.getByText(/EA Governance Office/)).toBeInTheDocument();
  });

  it("shows GOV-05 as Not available, never zero, when no decision fell due", () => {
    const none: ExecutiveGovernanceData = {
      ...data,
      effectiveness: {
        ...data.effectiveness,
        decision_implementation: {
          ...data.effectiveness.decision_implementation,
          status: "not_available",
          value: undefined,
          reason: { code: "no_eligible_decisions" },
          eligible: 0,
        },
        decision_implementation_tile: {
          ...gov05Tile,
          status: "not_available",
          value: null,
          confidence: null,
          reason: { code: "no_eligible_decisions" },
        },
      },
    };
    useApiQuery.mockImplementation((path: string | null) =>
      path && path.includes("/reports/executive/governance")
        ? { data: none, error: null, loading: false }
        : { data: null, error: null, loading: false },
    );
    renderPage();
    expect(screen.queryByText("40%")).toBeNull();
    expect(screen.getByText(/No approved decision's implementation deadline fell due/)).toBeInTheDocument();
    expect(screen.getByTestId("gov05-excluded")).toBeInTheDocument();
  });

  it("shows GOV-07 elapsed days per instrument, never pooled, with untimed decisions counted apart", () => {
    renderPage();
    const card = screen.getByTestId("gov07-turnaround");
    const adr = within(card).getByTestId("gov07-created_to_signed");
    expect(adr).toHaveTextContent("Architecture decisions");
    expect(adr).toHaveTextContent("Median: 4.5 calendar days");
    expect(adr).toHaveTextContent("Slowest: 12 calendar days");
    expect(adr).toHaveTextContent("Decisions timed: 3");
    expect(adr).not.toHaveTextContent(/not recorded/i);

    // No recorded ARB decision: Not available, never a zero, and the legacy count shown.
    const arb = within(card).getByTestId("gov07-created_to_first_decision");
    expect(arb).toHaveTextContent("Not available");
    expect(arb).toHaveTextContent("Lifecycle not recorded: 2");
    expect(arb).toHaveTextContent(/deferral is not a decision/);
    expect(arb).not.toHaveTextContent("Median");

    // Exceptions decided before the history are a current-state count.
    const exc = within(card).getByTestId("gov07-requested_to_first_decision");
    expect(exc).toHaveTextContent("Decided before history was kept (current state): 5");
  });

  it("states that governance-controlled time and working days are not available", () => {
    renderPage();
    const card = screen.getByTestId("gov07-turnaround");
    expect(card).toHaveTextContent(/This is elapsed time/);
    expect(card).toHaveTextContent(/Working days: not available/);
    // The old blanket Not-available tile for turnaround is gone.
    expect(screen.queryByText(/decision transition history and a confirmed business calendar/)).toBeNull();
  });

  it("keeps every exception lifecycle state apart in Activity", () => {
    renderPage();
    expect(screen.getByText("Awaiting verification 3")).toBeInTheDocument();
    expect(screen.getByText("Remediated (verified) 6")).toBeInTheDocument();
    expect(screen.getByText("Withdrawn 2")).toBeInTheDocument();
  });

  it("shows GOV-04 as verified remediation only, with every other outcome apart", () => {
    renderPage();
    const card = screen.getByTestId("gov04-resolution");
    expect(card).toHaveTextContent("25%");
    expect(card).toHaveTextContent(/Due exceptions in this period: 8/);
    expect(within(card).getByTestId("gov04-remediated_on_time")).toHaveTextContent(
      "Remediated and verified by expiry: 2",
    );
    expect(within(card).getByTestId("gov04-withdrawn")).toHaveTextContent(
      "Withdrawn (not a remediation): 2",
    );
    expect(within(card).getByTestId("gov04-rejected")).toHaveTextContent(
      "Rejected after approval (not a remediation): 0",
    );
    expect(within(card).getByTestId("gov04-expired_unresolved")).toHaveTextContent(
      "Expired, unresolved: 2",
    );
    expect(card).toHaveTextContent("Approved before the history was kept: 3");
    expect(card).toHaveTextContent("Requests rejected in this period: 4");
    expect(card).toHaveTextContent("Exceptions (each counted once)");
    expect(within(card).queryByTestId("gov04-cycles")).toBeNull();
  });

  it("shows approval-cycle counts apart from the exception counts", () => {
    const withCycles: ExecutiveGovernanceData = {
      ...data,
      effectiveness: {
        ...data.effectiveness,
        exception_resolution: {
          ...data.effectiveness.exception_resolution,
          approval_cycles: {
            unit_of_count: "approval_cycles",
            eligible: 10,
            outcomes: {
              remediated_on_time: 2,
              remediated_late: 1,
              withdrawn: 2,
              rejected: 2,
              awaiting_verification: 1,
              expired_unresolved: 2,
            },
          },
        },
      },
    };
    useApiQuery.mockImplementation((path: string | null) =>
      path && path.includes("/reports/executive/governance")
        ? { data: withCycles, error: null, loading: false }
        : { data: null, error: null, loading: false },
    );
    renderPage();
    const card = screen.getByTestId("gov04-resolution");
    // The exception distribution is unchanged: rejected stays 0 there.
    expect(within(card).getByTestId("gov04-rejected")).toHaveTextContent(
      "Rejected after approval (not a remediation): 0",
    );
    const cycles = within(card).getByTestId("gov04-cycles");
    expect(cycles).toHaveTextContent("Approval cycles due in this period: 10");
    expect(cycles).toHaveTextContent(/never added to them/);
    expect(within(cycles).getByTestId("gov04-cycle-rejected")).toHaveTextContent(
      "Rejected after approval (not a remediation): 2",
    );
  });

  it("shows GOV-04 as Not available, never zero, when nothing fell due", () => {
    const none: ExecutiveGovernanceData = {
      ...data,
      effectiveness: {
        ...data.effectiveness,
        exception_resolution: {
          ...data.effectiveness.exception_resolution,
          status: "not_available",
          value: undefined,
          reason: { code: "no_eligible_exceptions" },
          eligible: 0,
        },
      },
    };
    useApiQuery.mockImplementation((path: string | null) =>
      path && path.includes("/reports/executive/governance")
        ? { data: none, error: null, loading: false }
        : { data: null, error: null, loading: false },
    );
    renderPage();
    const card = screen.getByTestId("gov04-resolution");
    expect(card).toHaveTextContent("Not available");
    expect(card).not.toHaveTextContent("40%");
  });

  it("names the unconfirmed fiscal years when working days are not available (D-38)", () => {
    const unconfirmed: ExecutiveGovernanceData = {
      ...data,
      effectiveness: {
        ...data.effectiveness,
        turnaround: {
          ...data.effectiveness.turnaround,
          working_days: {
            status: "not_available",
            reason: { code: "calendar_not_confirmed", fiscal_years: [2026, 2027] },
          },
        },
      },
    };
    useApiQuery.mockImplementation((path: string | null) =>
      path && path.includes("/reports/executive/governance")
        ? { data: unconfirmed, error: null, loading: false }
        : { data: null, error: null, loading: false },
    );
    renderPage();
    expect(screen.getByTestId("gov07-working-days-na")).toHaveTextContent(
      "the business calendar is not confirmed for FY2026, FY2027",
    );
    expect(screen.queryByTestId("gov07-working-days-adr")).toBeNull();
  });

  it("shows working days per instrument once the calendar is confirmed", () => {
    const confirmed: ExecutiveGovernanceData = {
      ...data,
      effectiveness: {
        ...data.effectiveness,
        turnaround: {
          ...data.effectiveness.turnaround,
          working_days: {
            status: "ok",
            measure: "elapsed",
            unit: "working_days",
            instruments: {
              adr: { status: "ok", decisions: 3, median_days: 3, max_days: 8, not_computable: {} },
              arb: {
                status: "not_available",
                reason: { code: "no_recorded_decisions" },
                decisions: 0,
                not_computable: { calendar_not_confirmed: 2 },
              },
              exception: { status: "ok", decisions: 1, median_days: 1, max_days: 1, not_computable: {} },
            },
          },
        },
      },
    };
    useApiQuery.mockImplementation((path: string | null) =>
      path && path.includes("/reports/executive/governance")
        ? { data: confirmed, error: null, loading: false }
        : { data: null, error: null, loading: false },
    );
    renderPage();
    const adr = screen.getByTestId("gov07-working-days-adr");
    expect(adr).toHaveTextContent("Working days: median 3");
    expect(adr).toHaveTextContent("Slowest: 8 working days");
    const arb = screen.getByTestId("gov07-working-days-arb");
    expect(arb).toHaveTextContent("Working days: not available");
    expect(arb).toHaveTextContent("Started in a year without a confirmed calendar: 2");
    expect(screen.queryByTestId("gov07-working-days-na")).toBeNull();
  });

  it("shows governance-controlled time beside elapsed, with untimed records by cause", () => {
    renderPage();
    const adr = screen.getByTestId("gov07-processing-adr");
    expect(adr).toHaveTextContent("Under governance control: not available");
    expect(adr).toHaveTextContent("No recorded reason for a wait: 3");
    const arb = screen.getByTestId("gov07-processing-arb");
    expect(arb).toHaveTextContent("Under governance control: median 1.5 calendar days");
    expect(arb).toHaveTextContent("History not recorded: 2");
    expect(screen.getByTestId("gov07-processing-exception")).toHaveTextContent(
      "Under governance control: median 2 calendar days",
    );
    expect(screen.getByTestId("gov07-turnaround")).toHaveTextContent(/with a reason/);
  });

  it("lists the non-compliant records behind GOV-03 when the standards permission is held", () => {
    renderPage({ "tech_standards.view": true, "inventory.view": true });
    const list = screen.getByTestId("gov03-drilldown");
    expect(within(list).getByText("Billing")).toBeInTheDocument();
    expect(within(list).getByText("Legacy SOAP")).toBeInTheDocument();
    expect(within(list).getByText(/OldMQ/)).toBeInTheDocument();
  });

  it("does not request the drill-down without the standards permission", () => {
    renderPage();
    expect(screen.queryByTestId("gov03-drilldown")).not.toBeInTheDocument();
    const drillCalls = useApiQuery.mock.calls.filter(
      ([p]) => typeof p === "string" && p.includes("/drilldown"),
    );
    // The hook is still called (hooks are unconditional) but with a null path.
    expect(drillCalls).toHaveLength(0);
  });

  it("shows Not available with its reason when compliance cannot be assessed", () => {
    const na: ExecutiveGovernanceData = {
      ...data,
      effectiveness: {
        ...data.effectiveness,
        compliance: {
          ...compliance,
          status: "not_available",
          value: null,
          reason: { code: "no_assessed_population" },
        },
        coverage: { status: "not_available", reason: { code: "no_assessed_population" } },
      },
    };
    useApiQuery.mockImplementation((path: string | null) =>
      path && path.includes("/reports/executive/governance")
        ? { data: na, error: null, loading: false }
        : { data: null, error: null, loading: false },
    );
    renderPage({ "tech_standards.view": true });
    expect(screen.getByTestId("assessment-coverage")).toHaveTextContent("not available");
    expect(screen.getByText(/governed technology standard/)).toBeInTheDocument();
  });
});
