/** What the reports count and say, one block for each corrected page (F01 to F09). */
import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));
vi.mock("./ReportShell", () => import("@/test/govorgReports").then((m) => m.reportShellModule()));
vi.mock("./MetricCard", () => import("@/test/govorgReports").then((m) => m.metricCardModule()));

import { invalidateCardTypeCategories } from "@/hooks/useCardTypeCategories";
import i18n from "@/i18n";
import { setSemanticProfile } from "@/lib/semantics";
import { mockApi } from "@/test/apiMock";
import { exported, metrics, tables, withGovorgMetamodel } from "@/test/govorgReports";
import { withMetamodel } from "@/test/hooks";
import { renderWithProviders, userWith } from "@/test/render";
import type { CardType, Relation, RelationType } from "@/types";
import ApplicationDataCrudMatrix, { buildCrudMatrix, cellKey, isKnown, recordsOperations } from "./ApplicationDataCrudMatrix";
import { allChanges, type GapReport } from "./gapReport";
import CurrentVsTargetComparison, { compareStates } from "./CurrentVsTargetComparison";
import DataFlowMap from "./DataFlowMap";
import ExecutiveStrategyMap from "./ExecutiveStrategyMap";
import KpiScorecardReport from "./KpiScorecardReport";
import RepositoryFreshnessView from "./RepositoryFreshnessView";
import ServiceTraceabilityReport from "./ServiceTraceabilityReport";
import StrategyCascadeReport from "./StrategyCascadeReport";
import TechnologyLandscapeReport from "./TechnologyLandscapeReport";
import ValueChainReport from "./ValueChainReport";

const ref = (id: string, type: string) => ({ id, name: id, type });

beforeEach(() => {
  mockApi.reset();
  withGovorgMetamodel();
  setSemanticProfile("govorg");
});
afterEach(() => setSemanticProfile("nora"));

describe("KPI Scorecard", () => {
  const kpi = {
    id: "k1",
    name: "Coverage",
    unit: null,
    baseline: 65,
    actual: 75,
    target: 95,
    measured_on: null,
    target_on: null,
    progress: 33.3,
    measurement: "recorded",
    period: null,
  };
  const serve = (...kpis: object[]) =>
    mockApi.on("get", "/reports/kpi-scorecard", { kpis, summary: { kpis: kpis.length, measured: 1, verified: 0 } });

  it("shows the recorded values with the label of the unit", async () => {
    withMetamodel(
      [
        {
          key: "KPI",
          label: "KPI",
          fields_schema: [
            { section: "s", fields: [{ key: "measurementUnit", options: [{ key: "pc", label: "Percentage" }] }] },
          ],
        } as unknown as CardType,
      ],
      [],
    );
    serve({ ...kpi, unit: "pc" });
    renderWithProviders(<KpiScorecardReport />);
    await screen.findByText("Coverage");
    expect(tables()[0][1]).toEqual(["Coverage", "Percentage", "65", "75", "95", "33.3%", "Recorded, not verified"]);
  });

  it("tells a zero from a missing value", async () => {
    serve(
      { ...kpi, baseline: 0, actual: 0, progress: 0 },
      { ...kpi, id: "k2", name: "Empty", baseline: null, actual: null, progress: null, measurement: "not_measured" },
    );
    renderWithProviders(<KpiScorecardReport />);
    await screen.findByText("Empty");
    expect(tables()[0].slice(1).map((r) => r.slice(2, 7))).toEqual([
      ["0", "0", "95", "0%", "Recorded, not verified"],
      ["—", "—", "95", "—", "Not measured"],
    ]);
  });

  it("says when a measurement waits, and shows a verified one as such", async () => {
    serve(
      { ...kpi, period: { key: "2026-10", value: 75, status: "submitted" } },
      { ...kpi, id: "k2", name: "B", measurement: "verified", period: { key: "2026-10", value: 75, status: "verified" } },
    );
    renderWithProviders(<KpiScorecardReport />);
    await screen.findByText("B");
    expect(tables()[0].slice(1).map((r) => r[6])).toEqual([
      "Recorded, not verified2026-10: 75, awaiting verification",
      "Verified",
    ]);
  });

  it("shows an error instead of an empty scorecard", async () => {
    mockApi.fail("get", "/reports/kpi-scorecard", 403, "no");
    renderWithProviders(<KpiScorecardReport />);
    expect(await screen.findByRole("alert")).toHaveTextContent("kpi-scorecard");
  });
});

describe("Executive Strategy Map", () => {
  it("lists cancelled work beside its objective without counting it", async () => {
    mockApi.on("get", "/reports/strategy-map", {
      objectives: [
        {
          ...ref("Objective", "Objective"),
          kpi: null,
          capabilities: [],
          initiatives: [
            { ...ref("Running", "Project"), status: "active", delivery_status: "active", health: null, budget: 5, actual: null, applications: [] },
          ],
          cancelled: [ref("Dropped", "Project")],
        },
      ],
      summary: {
        objective_count: 1,
        initiative_count: 1,
        cancelled_count: 1,
        application_count: 0,
        total_budget: 5,
        total_actual: null,
        health_breakdown: { onTrack: 0, atRisk: 0, offTrack: 0 },
      },
    });
    renderWithProviders(<ExecutiveStrategyMap />);
    expect(await screen.findByText(/Cancelled, not counted/)).toHaveTextContent("Cancelled, not counted: Dropped");
    expect(metrics()[1]).toMatch(/: 1 \(1 cancelled, not counted\)$/);
  });

  it("is told apart in the cascade of the standard metamodel", async () => {
    setSemanticProfile("nora");
    mockApi.on("get", "/reports/strategy-cascade", {
      pillars: [],
      unpillared_objectives: [],
      unaligned_initiatives: [],
      summary: { pillars: 0, objectives: 0, programs: 0, initiatives: 0, projects: 0, unaligned: 0, cancelled: 2 },
    });
    renderWithProviders(<StrategyCascadeReport />);
    expect(await screen.findByText("Cancelled projects left out: 2")).toBeInTheDocument();
  });
});

describe("Data Domain & Flow Map", () => {
  it("shows data under each of its domains and the rest as without one", async () => {
    const row = (name: string, domains: string[]) => ({
      ...ref(name, "DataObject"),
      domains,
      applications: [],
      interfaces: [],
      components: [],
      is_orphan: false,
    });
    mockApi.on("get", "/reports/data-flow", {
      summary: { data_objects: 2, domains: 2, apps_touching_data: 0, orphans: 0, ungrouped: 1 },
      by_domain: [
        { domain: "Finance", count: 1 },
        { domain: "People", count: 1 },
      ],
      data_objects: [row("Both", ["Finance", "People"]), row("Neither", [])],
    });
    renderWithProviders(<DataFlowMap />);
    expect(await screen.findAllByRole("link", { name: "Both" })).toHaveLength(2);
    expect(screen.getByText("Also in People")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Neither" })).toHaveLength(1);
    expect(metrics()).toContain("No domain recorded: 1");
  });
});

describe("Application-Data CRUD Matrix", () => {
  const relation = (type: string, source: object, target: object, extra: Partial<Relation> = {}) =>
    ({ id: `${type}${Math.random()}`, type, source, target, attributes: {}, ...extra }) as Relation;
  const app = ref("App", "Application");
  const data = ref("Data", "DataObject");

  const answers = (known: object) => ({ create: "unknown", read: "unknown", update: "unknown", delete: "unknown", ...known });

  it("keeps yes, no, unknown and empty apart, and lets one yes of a pair win", () => {
    const operations = (attributes: object) => ({ attributes }) as Partial<Relation>;
    const { cells } = buildCrudMatrix([
      relation("govorgRel119", app, data, operations({ createsData: "no", readsData: "yes", updatesData: "unknown" })),
      relation("govorgRel128", app, data),
      relation("govorgRel119", app, ref("No", "DataObject"), operations({ createsData: "no" })),
      relation("govorgRel119", app, ref("Asked", "DataObject"), operations({ readsData: "unknown" })),
    ]);
    // "Produces" says yes to Create, also when "Uses" of the same pair says no.
    expect(cells.get(cellKey("App", "Data"))!.answers).toEqual(answers({ create: "yes", read: "yes" }));
    expect(cells.get(cellKey("App", "No"))!.answers).toEqual(answers({ create: "no" }));
    expect(isKnown(cells.get(cellKey("App", "No"))!)).toBe(true);
    expect(isKnown(cells.get(cellKey("App", "Asked"))!)).toBe(false);
    const govorg = [{ key: "govorgRel119", attributes_schema: [{ key: "readsData" }] }] as unknown as RelationType[];
    expect(recordsOperations(govorg)).toBe(true);
    // The same attribute on another "Uses" is not an application and its data.
    expect(recordsOperations([{ ...govorg[0], key: "govorgRel156" }])).toBe(false);
  });

  it("never reads an operation into a general relationship", () => {
    const { cells } = buildCrudMatrix([
      relation("govorgRel119", app, data),
      relation("govorgRel133", data, app),
      relation("govorgRel128", app, ref("Made", "DataObject")),
      relation("govorgRel119", app, ref("Past", "DataObject"), { lifecycle: { endOfLife: "2020-01-01" } }),
    ]);
    const used = cells.get(cellKey("App", "Data"))!;
    expect(isKnown(used)).toBe(false);
    expect(used.answers).toEqual(answers({}));
    expect([...used.relations]).toEqual([
      ["govorgRel119", false],
      ["govorgRel133", true],
    ]);
    // "Produces" is defined as creating the data.
    expect(cells.get(cellKey("App", "Made"))!.answers).toEqual(answers({ create: "yes" }));
    expect(cells.size).toBe(2);
  });

  it("reads recorded flags, and tells a recorded no from nothing recorded", () => {
    setSemanticProfile("nora");
    const { cells } = buildCrudMatrix([
      relation("relAppToDataObj", app, data, { attributes: { crudRead: true, crudDelete: false } }),
      relation("relAppToDataObj", app, ref("No", "DataObject"), { attributes: { crudRead: false } }),
      relation("relAppToDataObj", app, ref("Open", "DataObject")),
    ]);
    expect(cells.get(cellKey("App", "Data"))!.answers).toEqual(answers({ read: "yes", delete: "no" }));
    expect(isKnown(cells.get(cellKey("App", "No"))!)).toBe(true);
    expect(isKnown(cells.get(cellKey("App", "Open"))!)).toBe(false);
    const flagged = [{ key: "relAppToDataObj", attributes_schema: [{ key: "crudRead" }] }] as unknown as RelationType[];
    expect(recordsOperations(flagged)).toBe(true);
    expect(recordsOperations([{ key: "relAppToDataObj" } as RelationType])).toBe(false);
  });

  it("shows applications in rows, data in columns, and what is unknown", async () => {
    withMetamodel([], [{ key: "govorgRel119", label: "Uses", reverse_label: "Used By" } as RelationType]);
    mockApi.on("get", "/relations?types=govorgRel119,govorgRel128,govorgRel133", [
      relation("govorgRel119", app, data),
      relation("govorgRel119", ref("Clerk", "Application"), data, { attributes: { readsData: "yes", deletesData: "no" } }),
      relation("govorgRel128", ref("Maker", "Application"), data),
    ]);
    renderWithProviders(<ApplicationDataCrudMatrix />);
    expect(await screen.findByText(/cannot be recorded/)).toBeInTheDocument();
    expect(tables()[0]).toEqual([
      ["Application", "Data"],
      ["App", "? Uses"],
      ["Clerk", "C?RU?D ✕"],
      ["Maker", "CR?U?D?"],
    ]);
    const said = "Create: Unknown; Read: Yes; Update: Unknown; Delete: No";
    for (const answer of said.split("; ")) expect(screen.getAllByLabelText(answer).length).toBeGreaterThan(0);
    expect(JSON.stringify(exported())).toContain(said);
    expect(metrics().map((m) => m.split(" (")[0])).toEqual([
      "Recorded pairs: 3",
      "Create: 1",
      "Read: 1",
      "Update: 0",
      "Delete: 0",
      "No operation recorded: 1",
    ]);
    expect(JSON.stringify(exported())).toContain("? Uses");
  });

  it("says when nothing is recorded", async () => {
    mockApi.on("get", /^\/relations/, []);
    renderWithProviders(<ApplicationDataCrudMatrix />);
    expect(await screen.findByRole("alert")).toHaveTextContent("No relationship");
    expect(tables()).toEqual([]);
  });
});

describe("Technology Landscape", () => {
  it("names a second container, and keeps products out of the unassigned assets", async () => {
    const entry = (name: string, extra: object = {}) => ({
      ...ref(name, "Server"),
      subtype: null,
      security: false,
      network_segment: null,
      architecture_state: "current",
      depth: 0,
      ...extra,
    });
    mockApi.on("get", "/reports/technology-landscape", {
      data_centers: [{ ...entry("Site"), components: [entry("Virtual server", { depth: 2, also_in: ["Cluster B"] })] }],
      unassigned: [entry("Loose")],
      not_placeable: [entry("Database product")],
      segments: [],
      summary: { total: 4, data_centers: 1, located: 1, placements: 1, security_components: 0, segments: 0, unsegmented: 4, by_subtype: {} },
    });
    renderWithProviders(<TechnologyLandscapeReport />);
    expect(await screen.findByText("also in Cluster B")).toBeInTheDocument();
    expect(screen.getByText(/Unique assets in a data center: 1, listed 1 times/)).toBeInTheDocument();
    const block = (title: RegExp) => within(screen.getByText(title).parentElement!.parentElement!);
    expect(block(/Not assigned/).getAllByRole("link").map((a) => a.textContent)).toEqual(["Loose"]);
    expect(block(/no location of their own/).getAllByRole("link").map((a) => a.textContent)).toEqual(["Database product"]);
  });
});

describe("Service Traceability", () => {
  const card = (name: string, role: string, hops = 1) => ({
    ...ref(name, "Application"),
    architecture_state: "current",
    hops,
    role,
    path: { start: ref("Service", "GovService"), steps: [{ relation: "r1", reverse: false, card: ref(name, "Application") }] },
  });

  it("keeps an owner apart from the dependencies and tells the path", async () => {
    mockApi.on("get", "/reports/service-traceability?card_id=s1", {
      root: ref("Service", "GovService"),
      layers: [{ category: "Application", cards: [card("Portal", "dependency", 2), card("Unit", "ownership")] }],
      other: [card("Extra", "dependency")],
      scope: { cancelled_projects: 1 },
    });
    const { user } = renderWithProviders(<ServiceTraceabilityReport />, { route: "/reports/service-traceability?card_id=s1" });
    const portal = await screen.findByRole("link", { name: /^Portal .*\(indirect\)/ });
    expect(screen.getByText("Linked, not a dependency")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Unit .*\(owner\)/ })).toBeInTheDocument();
    // A layer without a column of its own is still shown.
    expect(screen.getByRole("link", { name: /^Extra/ })).toBeInTheDocument();
    expect(screen.getByText("Cancelled projects left out: 1")).toBeInTheDocument();
    await user.hover(portal);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Service → [r1] Portal");
  });

  it("names the layers in the reader's language", async () => {
    invalidateCardTypeCategories([{ key: "Application", label: "Application", translations: { ar: "التطبيقات" } }] as never);
    mockApi.on("get", "/reports/service-traceability?card_id=s1", {
      root: ref("Service", "GovService"),
      layers: [
        { category: "Application", cards: [card("Portal", "dependency")] },
        { category: "Own layer", cards: [] },
      ],
      other: [],
      scope: { cancelled_projects: 0 },
    });
    await i18n.changeLanguage("ar");
    try {
      renderWithProviders(<ServiceTraceabilityReport />, { route: "/reports/service-traceability?card_id=s1" });
      expect(await screen.findByText("التطبيقات")).toBeInTheDocument();
      // One without a name in the registry keeps its key.
      expect(screen.getByText("Own layer")).toBeInTheDocument();
    } finally {
      await i18n.changeLanguage("en");
      invalidateCardTypeCategories([]);
    }
  });

  it("asks for nothing before a service is chosen", () => {
    renderWithProviders(<ServiceTraceabilityReport />);
    expect(mockApi.calls.filter((c) => c.path.startsWith("/reports"))).toEqual([]);
  });
});

describe("Current vs Target", () => {
  const card = (id: string, architecture_state: string, change_type?: string, successor_id?: string, type = "Application") => ({
    ...ref(id, type),
    architecture_state: architecture_state as "current",
    change_type: change_type as undefined,
    successor_id,
  });
  const cards = [
    card("kept", "current"),
    card("retired", "current", "retire"),
    // `successor_id` sits on the new card and names the old one it succeeds.
    card("old", "current"),
    card("new", "target", undefined, "old"),
    card("planned", "target", "create"),
    card("interim", "transition"),
    card("stateless", "none"),
    card("delivers", "target", "create", undefined, "Project"),
  ];
  const change = (id: string, replaces?: string) => ({
    ...ref(id, "Application"),
    architecture_state: "current",
    change_type: null,
    priority: null,
    delivery: null,
    replaces: replaces ? ref(replaces, "Application") : null,
    initiatives: [],
  });
  const report = {
    buckets: { retire: [change("kept")], replace: [change("new", "old")], create: [change("planned")] },
    untraceable: [],
    summary: { total_changes: 3, untraceable: 0, delivered: null },
  };
  const outcome = (items: ReturnType<typeof compareStates>) => items.map((i) => [i.id, i.status, i.remains]);

  it("keeps the successor and lets the card it succeeds go", () => {
    expect(outcome(compareStates(cards))).toEqual([
      ["kept", "retained", true],
      ["retired", "retired", false],
      ["old", "replaced", false],
      ["new", "new-target", true],
      ["planned", "new-target", true],
      ["interim", "not-recorded", true],
    ]);
  });

  it("takes the changes of the gap report when it has them", () => {
    const items = compareStates(cards, allChanges(report as unknown as GapReport));
    expect(items.filter((i) => i.change).map((i) => i.id)).toEqual(["kept", "new", "planned"]);
    // Retired by its project: the card itself says nothing.
    expect(outcome(items)[0]).toEqual(["kept", "retired", false]);
    expect(outcome(items)[2]).toEqual(["old", "replaced", false]);
  });

  const figure = (label: string) =>
    screen.getAllByText(label).find((e) => e.tagName === "SPAN")!.parentElement!.textContent;

  it("counts the same changes as the gap report and says what it leaves out", async () => {
    mockApi.on("get", "/cards?page_size=10000", { items: cards });
    mockApi.on("get", "/reports/gap-analysis", report);
    renderWithProviders(<CurrentVsTargetComparison />);
    const basis = await screen.findByText(/without an architecture state, not counted: 1/);
    expect(basis).toHaveTextContent("Projects and initiatives deliver changes and are not counted: 1.");
    expect(figure("Changes")).toBe("3Changes");
    expect(screen.queryByText("delivers")).not.toBeInTheDocument();
  });

  it("says so when the reader may not see reports", async () => {
    mockApi.on("get", "/cards?page_size=10000", { items: cards });
    renderWithProviders(<CurrentVsTargetComparison />, { user: userWith("inventory.view") });
    expect(await screen.findByText(/your role may not see reports/)).toBeInTheDocument();
    expect(mockApi.calls.some((c) => c.path === "/reports/gap-analysis")).toBe(false);
  });
});
