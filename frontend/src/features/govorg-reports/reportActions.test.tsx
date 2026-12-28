/** What a reader can do on the GovOrg reports: choose, filter, record, export. */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));
vi.mock("@/components/CardPicker", () => import("@/test/govorgReports").then((m) => m.cardPickerModule()));
vi.mock("@/components/UserMultiSelect", () => import("@/test/govorgReports").then((m) => m.userPickerModule()));
vi.mock("@/features/reports/ReportShell", () => import("@/test/govorgReports").then((m) => m.reportShellModule()));
vi.mock("@/features/reports/MetricCard", () => import("@/test/govorgReports").then((m) => m.metricCardModule()));
const saveAs = vi.hoisted(() => vi.fn());
vi.mock("file-saver", () => ({ saveAs }));

import { setSemanticProfile } from "@/lib/semantics";
import { mockApi } from "@/test/apiMock";
import { choose, exported, field, metrics, payload, named, press, say, serveReport, tables, withGovorgMetamodel } from "@/test/govorgReports";
import { renderWithProviders, userWith } from "@/test/render";
import * as alignmentDocx from "./alignmentDocx";
import ArchitectureChangesReport from "./ArchitectureChangesReport";
import CapabilityCoverageReport, { groupByRoot } from "./CapabilityCoverageReport";
import DgaEvidenceReport from "./DgaEvidenceReport";
import ExecutiveValueReport from "./ExecutiveValueReport";
import MandateCoverageReport from "./MandateCoverageReport";
import OpenSourceReport from "./OpenSourceReport";
import ProjectAlignmentReport from "./ProjectAlignmentReport";
import TechnologyExposureReport from "./TechnologyExposureReport";
import TimeRationalizationReport from "./TimeRationalizationReport";
import type { CapabilityRow, EvidencePack, ExecutiveValue, ProjectAlignment, StoredAssessment } from "./types";

const loaded = () => screen.findAllByRole("table");
const asked = (path: RegExp) => mockApi.callsOf("get", path).map((c) => c.path);

beforeEach(() => {
  mockApi.reset();
  mockApi.on("get", "/metamodel/categories", []);
  mockApi.on("post", /./, {});
  mockApi.on("put", /./, {});
  withGovorgMetamodel();
  setSemanticProfile("govorg");
  saveAs.mockClear();
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T09:00:00Z") });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  setSemanticProfile("nora");
});

describe("choices", () => {
  it("mandates on another day", async () => {
    serveReport("mandates");
    renderWithProviders(<MandateCoverageReport />);
    await loaded();
    fireEvent.change(field(say("mandate.asOf")), { target: { value: "2025-01-01" } });
    await waitFor(() => expect(asked(/mandates/)).toEqual(["/reports/govorg/mandates?as_of=2026-12-24", "/reports/govorg/mandates?as_of=2025-01-01"]));
  });

  it("another support window", async () => {
    serveReport("technology-exposure");
    const { user } = renderWithProviders(<TechnologyExposureReport />);
    await loaded();
    const [first, second] = asked(/exposure/)[0].match(/\d+/g) ?? [];
    await user.click(field(say("tech.window")));
    const options = await screen.findAllByRole("option");
    expect(options[0]).toHaveTextContent(say("tech.windowOf", { first, second }));
    await user.click(options[1]);
    await waitFor(() => expect(asked(/exposure/)).toHaveLength(2));
    const [next] = asked(/exposure/)[1].match(/\d+/g) ?? [];
    expect(options[1]).toHaveTextContent(next);
    expect(next).not.toBe(first);
  });

  it.each(["products", "categories"] as const)("products listed by %s", async (view) => {
    serveReport("technology-exposure");
    renderWithProviders(<TechnologyExposureReport view={view} />);
    await loaded();
    const [header, ...rows] = tables()[0];
    expect(header[0]).toBe(say("tech.category"));
    const categories = rows.map((r) => r[0]);
    if (view === "categories") expect(categories).toEqual([...categories].sort((a, b) => a.localeCompare(b)));
    expect(rows).toHaveLength(payload("technology-exposure").products.length);
    expect(rows).toMatchSnapshot();
  });

  it("TIME limits that cannot cross, and the register only for who may open it", async () => {
    serveReport("time");
    const { user } = renderWithProviders(<TimeRationalizationReport />, { user: userWith("reports.view") });
    await loaded();
    expect(screen.queryByText(say("time.register"))).toBeNull();
    await user.click(field(say("time.lowUpTo")));
    expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual(["1", "2", "3"]);
    await user.click(screen.getByRole("option", { name: "3" }));
    await waitFor(() => expect(asked(/time/).slice(-1)).toEqual(["/reports/govorg/time?low_max=3&high_min=4"]));
    await user.click(field(say("time.highFrom")));
    expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual(["4", "5"]);
    await user.click(screen.getByRole("option", { name: "5" }));
    await waitFor(() => expect(asked(/time/).slice(-1)).toEqual(["/reports/govorg/time?low_max=3&high_min=5"]));
  });

  it("the register is linked for who may open it", async () => {
    serveReport("time");
    renderWithProviders(<TimeRationalizationReport />, { user: userWith("rationalization.view") });
    await loaded();
    expect(screen.getByText(say("time.register"))).toHaveAttribute("href", "/rationalization");
  });

  it("a hidden cost is said, never shown as an amount", async () => {
    const d = payload("time");
    serveReport("time", { ...d, applications: d.applications.map((a) => ({ ...a, cost_visible: false, annual_cost: null })) });
    renderWithProviders(<TimeRationalizationReport />);
    await loaded();
    expect(new Set(tables()[0].slice(1).map((r) => r[r.length - 1]))).toEqual(new Set([say("time.costHidden")]));
  });

  it("another quarter of the value report", async () => {
    serveReport("executive-value");
    const { user } = renderWithProviders(<ExecutiveValueReport />);
    await loaded();
    const other = payload("executive-value").available_periods.find((p) => p !== payload("executive-value").period.key) as string;
    await choose(user, say("value.period"), other);
    await waitFor(() => expect(asked(/executive/).slice(-1)).toEqual([`/reports/govorg/executive-value?period=${other}`]));
  });

  it("benefits by currency, confirmed apart from reported, and the forecast apart from both", async () => {
    const d = payload("executive-value") as unknown as ExecutiveValue;
    const amount = (currency: string, planned: number, confirmed: number, reported: number) => ({ currency, planned, confirmed, reported });
    serveReport("executive-value", {
      ...d,
      benefits: {
        ...d.benefits,
        fiscal_year: 2026,
        amounts: [amount("SAR", 900, 100, 250)],
        previous_amounts: [amount("USD", 0, 7, 8)],
      },
    });
    renderWithProviders(<ExecutiveValueReport />);
    await loaded();
    const row = (kind: string, currency: string, ...values: string[]) => [`${say(`value.amount.${kind}`)} (${currency})`, ...values];
    // The projects come first, then the comparison.
    expect(tables()[1].slice(3)).toEqual([
      row("confirmed", "SAR", "100", "0"),
      row("reported", "SAR", "250", "0"),
      row("confirmed", "USD", "0", "7"),
      row("reported", "USD", "0", "8"),
    ]);
    expect(metrics()).toContain(`${say("value.forecast")}: 900 SAR (${say("value.forecastHelp")})`);
  });
});

describe("the capability map", () => {
  const row = (id: string, parent_id: string | null) => ({ id, parent_id }) as CapabilityRow;
  const shape = (rows: CapabilityRow[]) => groupByRoot(rows).map((g) => [g.root.id, g.below.map((b) => b.id)]);

  it("groups by the top of the tree", () => {
    expect(shape([row("a", null), row("b", "a"), row("c", "b"), row("d", null)])).toEqual([["a", ["b", "c"]], ["d", []]]);
  });
  it("a card under a hidden parent, or in a loop, is its own top", () => {
    expect(shape([row("a", "hidden"), row("b", "c"), row("c", "b")])).toEqual([["a", []], ["b", []], ["c", []]]);
  });

  it("each overlay says its value; not assessed is never a level", async () => {
    const d = payload("capabilities");
    const [first] = d.capabilities;
    serveReport("capabilities", {
      ...d,
      assessments_included: false,
      capabilities: [{ ...first, parent_id: null, importance: null, confirmed_level: 4, target_level: 5, realization: "approved", gap: { reference: "GAP-9", remaining: 1, status: "open" } }, { ...first, id: "x", name: "Other", parent_id: null, realization: "none", importance: "high", confirmed_level: null, target_level: null, gap: null }],
    });
    const { user } = renderWithProviders(<CapabilityCoverageReport />);
    await loaded();
    expect(screen.getByText(say("capability.assessmentsHidden"))).toBeInTheDocument();
    const tiles = () => screen.getAllByRole("link").slice(0, 2).map((l) => l.lastElementChild?.textContent);
    expect(tiles()).toEqual(["4", say("notAssessed")]);
    const expected: [string, (string | undefined)[]][] = [
      ["target", ["5", say("notAssessed")]],
      ["gap", ["1", say("capability.noGap")]],
      ["realization", [say("capability.realized.approved"), say("capability.realized.none")]],
      ["importance", [say("notRecorded"), "High"]],
    ];
    for (const [overlay, values] of expected) {
      await choose(user, say("capability.overlay"), say(`capability.overlayOf.${overlay}`));
      expect(tiles()).toEqual(values);
    }
    expect(tables()[0][1].slice(-1)).toEqual([`GAP-9: 1 (${say("gap.status.open")})`]);
  });
});

describe("architecture changes", () => {
  it("links a project as a proposal, through the relationship that states a change", async () => {
    const d = payload("changes");
    const change = d.changes.find((c) => c.type === "Application")!;
    serveReport("changes", { ...d, changes: [{ ...change, state: "current" }, { ...change, id: "t", name: "Bridge", state: "transition", traced: false, projects: [], baseline: null, baseline_missing: true }] });
    const { user } = renderWithProviders(<ArchitectureChangesReport />);
    await loaded();
    expect(screen.getAllByText(say("change.untraced")).length).toBeGreaterThan(0);
    for (const [index, state] of [[0, "target"], [1, "transition"]] as const) {
      await user.click(screen.getAllByRole("button", { name: say("change.link") })[index]);
      await press(user, `pick ${say("project")}`);
      await user.click(field(say("change.action")));
      const [option] = await screen.findAllByRole("option");
      await user.click(option);
      await press(user, "Save");
      await waitFor(() => expect(mockApi.callsOf("post")).toHaveLength(index + 1));
      expect(mockApi.callsOf("post")[index]).toMatchObject({
        path: "/relations",
        body: { source_id: "picked-card", target_id: index ? "t" : change.id, attributes: { architectureState: state, deliveryStatus: "proposed" } },
      });
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    }
    const { type } = mockApi.callsOf("post")[0].body as { type: string };
    const used = payload("relationTypes").find((r) => r.key === type)!;
    expect([used.source_type_key, used.target_type_key]).toEqual(["Project", "Application"]);
    expect(used.attributes_schema.map((f) => f.key)).toContain("changeAction");
  });

  it("offers it only to who may add relationships", async () => {
    serveReport("changes");
    renderWithProviders(<ArchitectureChangesReport />, { user: userWith("reports.view") });
    await loaded();
    expect(screen.queryByRole("button", { name: named(say("change.link")) })).toBeNull();
  });
});

describe("the evidence pack", () => {
  const pack = (change: Partial<NonNullable<EvidencePack["pack"]>> = {}) => ({
    id: "pk",
    title: "Pack 1",
    scope: "All",
    status: "draft",
    as_of: "2026-12-01",
    rule_version: "GovOrg 1.5.0",
    reviewed_by: null,
    decided_by: null,
    decided_at: null,
    decision_note: null,
    ...change,
  });
  const base = payload("dga-evidence") as unknown as EvidencePack;
  const open = async (change: Partial<EvidencePack>) => {
    serveReport("dga-evidence", { ...base, can_manage: false, can_review: false, can_approve: false, ...change });
    const view = renderWithProviders(<DgaEvidenceReport />);
    await loaded();
    return view;
  };
  const sent = (method: "post" | "put") => mockApi.callsOf(method).map((c) => [c.path, c.body]);

  it("nothing is ready until a pack is approved", async () => {
    await open({ pack: null, has_draft: false, summary: { ...base.summary, readiness_pct: null, evidenced: 0, applicable: 0 } });
    expect(screen.getByText(say("evidencePack.noPack"))).toBeInTheDocument();
    expect(metrics()[0]).toBe(`${say("evidencePack.readiness")}: ${say("notAssessed")} (${say("ofTotal", { part: 0, total: 0 })})`);
    expect(screen.queryByRole("button", { name: named(say("evidencePack.start")) })).toBeNull();
  });

  it("starts a pack and shows it", async () => {
    const { user } = await open({ pack: null, has_draft: false, can_manage: true });
    await press(user, say("evidencePack.start"));
    await user.type(field(say("assess.scope")), "Everything");
    await press(user, "Save");
    await waitFor(() =>
      expect(sent("post")).toEqual([
        ["/architecture-assessments", { kind: "dga_evidence", title: say("evidencePack.title"), scope: "Everything", as_of: "2026-12-24" }],
      ]),
    );
    await waitFor(() => expect(asked(/draft=true/).length).toBeGreaterThan(0));
  });

  it("answers one requirement, or every one of its block", async () => {
    const block = { ...base.requirements[0], kind: "block" as const, elements: ["ST-01"], id: "R1", artifact: { id: "c9", name: "Card nine", type: "Vision" }, result: "compliant" as const, evidence: "Old", artifact_approved: true };
    const attribute = { ...block, kind: "attribute" as const, id: "R2", elements: ["ST-01-A003"], artifact: null };
    const relation = { ...block, kind: "relationship" as const, id: "R3", elements: ["REL-008"], types: ["Vision", "Mission"], artifact: null };
    const { user } = await open({ pack: pack(), can_manage: true, requirements: [block, attribute, relation] });
    await user.click(screen.getByText("R1"));
    expect(screen.getByText(`pick ${say("evidencePack.replaceArtifact", { name: "Card nine" })}`)).toBeInTheDocument();
    await user.clear(field(say("evidence")));
    await user.type(field(say("evidence")), "New");
    await choose(user, say("evidencePack.applyTo"), say("evidencePack.wholeBlock", { n: 2 }));
    await press(user, "Save");
    await waitFor(() =>
      expect(sent("put")).toEqual([
        ["/architecture-assessments/pk/requirements", { result: "compliant", evidence: "New", card_id: "c9", criteria: ["R1", "R2"] }],
      ]),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(screen.getByText("R3"));
    // A relationship belongs to no block.
    expect(screen.queryByText(say("evidencePack.applyTo"))).toBeNull();
    await press(user, `pick ${say("evidencePack.artifact")}`);
    // The filter above the table is called Result as well.
    await user.click(within(screen.getByRole("dialog")).getByLabelText(new RegExp(`^${say("result")}`)));
    await user.click(await screen.findByRole("option", { name: say("evidencePack.resultOf.not_applicable") }));
    await press(user, "Save");
    await waitFor(() => expect(sent("put")[1][1]).toEqual({ result: "not_applicable", evidence: "Old", card_id: "picked-card", criteria: ["R3"] }));
  });

  it("a decided pack cannot be answered", async () => {
    const { user } = await open({ pack: pack({ status: "approved", decided_by: "Approver" }), can_manage: true, has_draft: true });
    await user.click(screen.getAllByText(base.requirements[0].id)[0]);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getAllByRole("alert").map((a) => a.textContent)).toContain(
      `Pack 1 · ${say("assessmentStatus.approved")} · 01 Dec 2026 · ${say("decidedBy")}: Approver`,
    );
  });

  it.each([
    ["submit", "draft", "can_manage", null, {}],
    ["review", "submitted", "can_review", "accept", { decision: "accept", note: null }],
    ["decide", "reviewed", "can_approve", "assessmentStatus.approved", { decision: "approved", note: null }],
  ])("%s", async (step, status, right, choice, body) => {
    const { user } = await open({ pack: pack({ status }), [right]: true, has_draft: true });
    await press(user, say(`align.${step}`));
    expect(screen.getByText(say(`evidencePack.${step}Help`))).toBeInTheDocument();
    if (choice) await choose(user, say("decision"), say(choice));
    await press(user, say(`align.${step}`));
    await waitFor(() => expect(sent("post")).toEqual([[`/architecture-assessments/pk/${step}`, body]]));
  });

  it("filters by domain and counts hidden types on request", async () => {
    const { user } = await open({ pack: null, has_draft: true });
    const [domain] = base.requirements.map((r) => r.domain).filter(Boolean) as string[];
    await choose(user, say("evidencePack.domain"), domain);
    expect(tables()[0]).toHaveLength(1 + base.requirements.filter((r) => r.domain === domain).length);
    await user.click(screen.getByLabelText(say("evidencePack.countHidden")));
    await user.click(screen.getByLabelText(say("evidencePack.showDraft")));
    await waitFor(() => expect(asked(/dga/).slice(-1)).toEqual(["/reports/govorg/dga-evidence?draft=true&include_hidden=true"]));
  });

  it("says in the file that a mapped requirement is not a met one", async () => {
    const write = vi.spyOn(alignmentDocx, "exportAlignmentDocx").mockResolvedValue();
    const { user } = await open({ pack: pack({ reviewed_by: "Reviewer", decided_by: "Approver", decision_note: "Once" }), restricted: true, summary: { ...base.summary, readiness_pct: 50, evidenced: 1, applicable: 2, not_assessed: 3, source_items: 5 } });
    await press(user, say("align.word"));
    await waitFor(() => expect(write).toHaveBeenCalled());
    const file = write.mock.calls[0][0];
    expect(file.lines).toEqual([
      `Pack 1 · ${say("assessmentStatus.draft")} · 01 Dec 2026 · GovOrg 1.5.0`,
      `${say("assess.scope")}: All`,
      say("assess.by.reviewed", { name: "Reviewer" }),
      `${say("decidedBy")}: Approver · Once`,
      `${say("evidencePack.readiness")}: 50% · ${say("ofTotal", { part: 1, total: 2 })}`,
      `${say("notAssessed")}: 3 / 5`,
      say("evidencePack.withoutHidden"),
      say("evidencePack.mappingNote"),
      say("evidencePack.internalNote"),
      say("restricted"),
    ]);
    expect(file).toMatchObject({ rtl: false, filename: "dga-evidence_2026-12-24.docx" });
    expect(file.sheets[0].rows).toHaveLength(base.requirements.length);
  });

  it("says when the file cannot be written", async () => {
    vi.spyOn(alignmentDocx, "exportAlignmentDocx").mockRejectedValue(new Error("Disk full"));
    const { user } = await open({ pack: null });
    await press(user, say("align.word"));
    expect(await screen.findByText("Disk full")).toBeInTheDocument();
  });
});

describe("the alignment of a project", () => {
  const PATH = "/reports/project-alignment?project=p1";
  const rights = { can_manage: false, can_review: false, can_approve: false };
  const base = payload("project-alignment") as unknown as ProjectAlignment;
  const stored = { ...(payload("alignment-stored") as unknown as StoredAssessment), id: "s2", title: "Second" };
  const ref = (name: string, type = "Application") => ({ id: name, name, type });
  const FULL: ProjectAlignment = {
    ...base,
    ...rights,
    restricted: true,
    standards: { results: { non_compliant: 1 }, uses: [{ asset: ref("Portal"), product: ref("Java 8"), standard: "Java", result: "non_compliant" }] },
    risks: [{ id: "r", reference: "R-1", title: "Late", status: "identified", level: "high", cards: [ref("Portal")] }],
    gaps: [{ id: "g", reference: "GAP-1", card: ref("Permits"), status: "open" }],
  } as unknown as ProjectAlignment;
  const open = async (d: ProjectAlignment, user = userWith("assessments.view")) => {
    serveReport("project-alignment", d);
    mockApi.on("get", /^\/reports\/govorg\/project-alignment\/p1$/, d);
    mockApi.on("get", /^\/architecture-assessments\?/, [stored, { ...stored, id: "s1", title: "First", as_of: "2026-10-01", status: "rejected" }]);
    mockApi.on("get", /^\/architecture-assessments\/s\d$/, (path: string) => ({ ...stored, id: path.slice(-2), title: path.endsWith("s1") ? "First" : "Second" }));
    const view = renderWithProviders(<ProjectAlignmentReport />, { route: PATH, user });
    await loaded();
    return view;
  };

  it("asks for a project first", async () => {
    const { user } = renderWithProviders(<ProjectAlignmentReport />);
    expect(mockApi.calls).toEqual([]);
    mockApi.on("get", /./, []);
    serveReport("project-alignment", base);
    mockApi.on("get", "/reports/govorg/project-alignment/picked-card", base);
    await press(user, `pick ${say("project")}`);
    await waitFor(() => expect(asked(/project-alignment\//)).toEqual(["/reports/govorg/project-alignment/picked-card"]));
  });

  it("names the project it was opened with by a link", async () => {
    await open({ ...base, ...rights, project: { ...base.project, id: "p1", name: "Permit Renewal" } } as ProjectAlignment);
    expect(screen.getByRole("button", { name: `pick ${say("project")}` })).toHaveAttribute("title", "Permit Renewal");
  });

  it("counts a card that is used and changed as affected once, not as only used", async () => {
    const change = { ...base.changes[0], card: ref("Portal"), also_used: true };
    await open({
      ...base,
      ...rights,
      project: { ...base.project, cancelled: true },
      changes: [change],
      uses: [ref("Portal"), ref("Library")],
      only_used: [ref("Library")],
      summary: { affected: 2, changed: 1, changed_and_used: 1, only_used: 1, delivered: 0 },
    });
    expect(metrics()).toEqual(
      expect.arrayContaining([
        "Affected cards: 2 (Changed: 1; only used: 1)",
        "Architecture changes: 1 (Delivered: 0; the others are not)",
      ]),
    );
    expect(tables().flat().find((r) => r[0] === "Portal")?.[2]).toBe("Yes");
    expect(exported()[say("align.onlyUses")].slice(1).flat()).toContain("Library");
    expect(screen.getByText(/This project is cancelled/)).toBeInTheDocument();
  });

  it("shows and exports everything it was given", async () => {
    await open(FULL);
    expect(await screen.findAllByText(/Second/)).not.toHaveLength(0);
    await waitFor(() => expect(Object.keys(exported())[0]).toBe(say("align.criteria")));
    expect({ metrics: metrics(), tables: tables(), exported: exported() }).toMatchSnapshot();
  });

  it("shows another assessment when it is chosen", async () => {
    const { user } = await open(FULL);
    await user.click(await screen.findByLabelText(say("align.version")));
    await user.click(await screen.findByRole("option", { name: `01 Oct 2026 · ${say("assessmentStatus.rejected")} · First` }));
    await waitFor(() => expect(asked(/assessments\/s1/)).toHaveLength(1));
    expect(await screen.findByText("First")).toBeInTheDocument();
  });

  it("keeps what the reader may not see out of it, and names what is missing", async () => {
    await open({ ...base, ...rights, standards: null, risks: null, gaps: null, objectives: [], changes: [] } as unknown as ProjectAlignment, userWith("reports.view"));
    expect(asked(/assessments/)).toEqual([]);
    expect(metrics().slice(3)).toEqual([`${say("align.breaches")}: —`, `${say("align.risks")}: —`]);
    expect(Object.keys(exported())).toEqual([say("align.objectives"), say("align.changes"), say("align.onlyUses")]);
    expect(screen.getByText(say("error.no_trace"))).toBeInTheDocument();
    expect(screen.getByText(say("error.no_change"))).toBeInTheDocument();
  });

  it("writes a Word file that says it is no funding approval", async () => {
    const write = vi.spyOn(alignmentDocx, "exportAlignmentDocx").mockResolvedValueOnce().mockRejectedValueOnce(new Error("Disk full"));
    const { user } = await open(FULL);
    await waitFor(() => expect(Object.keys(exported())[0]).toBe(say("align.criteria")));
    await press(user, say("align.word"));
    await waitFor(() => expect(write).toHaveBeenCalled());
    const file = write.mock.calls[0][0];
    expect(file.title).toBe(`${say("align.title")}: ${base.project.name}`);
    expect(file.lines.slice(1)).toEqual([
      `Second · ${say(`assessmentStatus.${stored.status}`)} · 23 Dec 2026`,
      `${say("assess.scope")}: ${stored.scope}`,
      `${say("decidedBy")}: Approver · Close the open criterion`,
      say("align.notFunding"),
      say("restricted"),
    ]);
    expect(file.sheets.map((s) => s.name)).toEqual(["criteria", "objectives", "changes", "onlyUses", "standards", "risks", "gaps"].map((k) => say(`align.${k}`)));
    await press(user, say("align.word"));
    expect(await screen.findByText("Disk full")).toBeInTheDocument();
  });

  it("the file itself opens as a document, in either direction", async () => {
    await alignmentDocx.exportAlignmentDocx({
      title: "T",
      lines: ["L"],
      sheets: [
        { name: "Full", columns: [{ key: "a", label: "A" }], rows: [{ a: "1" }] },
        { name: "Empty", columns: [{ key: "a", label: "A" }], rows: [] },
      ],
      empty: "None",
      rtl: true,
      filename: "f.docx",
    });
    expect(saveAs).toHaveBeenCalledWith(expect.any(Blob), "f.docx");
    expect((saveAs.mock.calls[0][0] as Blob).size).toBeGreaterThan(1000);
  });
});

describe("the assessment of a report row", () => {
  it("opens the assessments of that card and reads the report again after a step", async () => {
    const d = payload("open-source");
    serveReport("open-source", { ...d, can_manage: true });
    const stored = payload("alignment-stored") as unknown as StoredAssessment;
    mockApi.on("get", /^\/architecture-assessments\?/, [{ ...stored, id: "s2", title: "Second", status: "draft" }, { ...stored, id: "s1", title: "First", status: "rejected" }]);
    mockApi.on("get", /^\/architecture-assessments\/s\d$/, (path: string) => ({ ...stored, id: path.slice(-2), title: path.endsWith("s1") ? "First" : "Second", status: path.endsWith("s1") ? "rejected" : "draft" }));
    const { user } = renderWithProviders(<OpenSourceReport />);
    await loaded();
    await user.click(within(screen.getAllByRole("table")[0]).getAllByRole("button", { name: say("notAssessed") })[0]);
    const dialog = await screen.findByRole("dialog", { name: d.applications[0].name });
    await within(dialog).findByText("Second");
    expect(asked(/assessments\?/)).toEqual([`/architecture-assessments?kind=open_source&subject_card_id=${d.applications[0].id}`]);
    await user.click(within(dialog).getByLabelText(say("align.version")));
    await user.click(await screen.findByRole("option", { name: /First/ }));
    await within(dialog).findByText("First");
    await user.click(within(dialog).getByRole("button", { name: say("align.submit") }));
    await user.click(within(screen.getAllByRole("dialog").slice(-1)[0]).getByRole("button", { name: say("align.submit") }));
    await waitFor(() => expect(asked(/open-source/)).toHaveLength(2));
    expect(mockApi.callsOf("post").map((c) => c.path)).toEqual(["/architecture-assessments/s1/submit"]);
    await user.click(await screen.findByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
