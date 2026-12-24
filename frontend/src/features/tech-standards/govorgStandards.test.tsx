/** The technology standards of a GovOrg workspace: uses, scopes and classification. */
import { useState } from "react";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));
vi.mock("@/components/CardPicker", () => import("@/test/govorgReports").then((m) => m.cardPickerModule()));
vi.mock("@/components/UserMultiSelect", () => import("@/test/govorgReports").then((m) => m.userPickerModule()));
vi.mock("./TechRadarPolar", () => ({
  default: (p: { matrix: Record<string, Record<string, { id: string; name: string }[]>>; onBlipClick: (b: { id: string }) => void }) =>
    Object.values(p.matrix)
      .flatMap((by) => Object.values(by).flat())
      .map((s) => (
        <button key={s.id} type="button" onClick={() => p.onBlipClick(s)}>
          {s.name}
        </button>
      )),
}));

import ProductClassificationSection from "@/features/cards/sections/ProductClassificationSection";
import i18n from "@/i18n";
import { setSemanticProfile } from "@/lib/semantics";
import { mockApi } from "@/test/apiMock";
import { choose, field, named, press, tables, withGovorgMetamodel } from "@/test/govorgReports";
import { renderWithProviders, userWith } from "@/test/render";
import type { StandardScope, TechnologyDeployment } from "@/types";
import DeploymentCompliance from "./DeploymentCompliance";
import StandardScopeEditor from "./StandardScopeEditor";
import TechnologyStandardsRadar from "./TechnologyStandardsRadar";
import TechnologyUseMatrix from "./TechnologyUseMatrix";

const say = (key: string, o?: Record<string, unknown>) => String(i18n.t(`reports:techStandards.${key}`, o));
const option = (key: string, label: string) => ({ key, label });
const OPTIONS = {
  categories: [option("lang", "Languages")],
  usage_roles: [option("runtime", "Runtime")],
  environments: [option("prod", "Production"), option("test", "Testing")],
};
const USE: TechnologyDeployment = {
  asset: { id: "a1", name: "Portal", type: "Application" },
  product: { id: "p1", name: "Java", type: "TechnologyProduct" },
  product_category: "lang",
  product_version: "8",
  usage_role: "runtime",
  environments: ["prod"],
  vendor_support_end: "2025-01-31",
  vendor_extended_support_end: "2027-01-31",
  result: "non_compliant",
  reason: null,
  standard: { id: "s1", name: "Java standard", status: "prohibited" },
  exception_id: null,
  exception_expiry: null,
};
const UNKNOWN: TechnologyDeployment = {
  ...USE,
  asset: { id: "h1", name: "Host", type: "Server" },
  product: { id: "p2", name: "Agent", type: "TechnologyProduct" },
  product_category: null,
  product_version: null,
  usage_role: null,
  environments: [],
  vendor_support_end: null,
  vendor_extended_support_end: null,
  result: "not_assessed",
  reason: "no_standard",
  standard: null,
};
const RESULTS = { non_compliant: 1, not_assessed: 1 };
const OK = { status: "ok", assessed: 1, population: 2, coverage_pct: 50, compliance_pct: 0 } as never;

beforeEach(() => {
  mockApi.reset();
  mockApi.on("get", "/tech-standards/scope-options", OPTIONS);
  mockApi.on("post", /./, { id: "made" });
  mockApi.on("put", /./, {});
  mockApi.on("patch", /./, {});
  withGovorgMetamodel();
  setSemanticProfile("govorg");
});
afterEach(() => setSemanticProfile("nora"));

describe("DeploymentCompliance", () => {
  const onChanged = vi.fn();
  const open = (props: Partial<Parameters<typeof DeploymentCompliance>[0]> = {}) => {
    onChanged.mockClear();
    return renderWithProviders(
      <DeploymentCompliance deployments={[USE, UNKNOWN]} results={RESULTS} assessment={OK} canRequest canRecord onChanged={onChanged} {...props} />,
    );
  };

  it("keeps the vendor's date, the classification and the result apart", async () => {
    open();
    await screen.findByText("Runtime");
    expect(tables()[0].slice(1)).toEqual([
      [
        "Portal",
        "JavaLanguages · 8",
        "Runtime",
        "Production",
        `31 Jan 2025${say("use.extended", { date: "31 Jan 2027" })}`,
        `${say("status.prohibited")}Java standard`,
        say("result.non_compliant"),
        say("use.requestException"),
      ],
      ["Host", "Agent", "—", "—", "—", say("status.not_assessed"), `${say("result.not_assessed")}${say("reason.no_standard")}`, ""],
    ]);
    expect(screen.getByText(say("use.compliance", { pct: 0 }))).toBeInTheDocument();
    expect(screen.getByTestId("compliance-coverage")).toHaveTextContent("50");
  });

  it("claims nothing when nothing was assessed", () => {
    open({ deployments: [], assessment: { status: "unavailable", reason: { code: "no_governed_category" } } as never });
    expect(screen.getByTestId("compliance-unassessed")).toHaveTextContent("No technology standard references a category yet");
    expect(screen.getByText(say("scanNotAssessed"))).toBeInTheDocument();
    expect(screen.getByText(say("use.empty"))).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: named(say("use.record")) })).toBeNull();
  });

  it("filters by a result, and shows all again", async () => {
    const { user } = open();
    const chip = screen.getByRole("button", { name: `${say("result.not_assessed")}: 1` });
    expect(screen.getByRole("button", { name: `${say("result.compliant")}: 0` })).toBeInTheDocument();
    await user.click(chip);
    expect(chip).toHaveAttribute("aria-pressed", "true");
    expect(tables()[0].slice(1).map((r) => r[0])).toEqual(["Host"]);
    await user.click(chip);
    expect(tables()[0]).toHaveLength(3);
  });

  it("asks for an exception for this use only, with an end date", async () => {
    const { user } = open();
    await press(user, say("use.requestException"));
    expect(field(say("scope.environment"))).toHaveTextContent("Production");
    await user.type(field(say("colJustification")), "Migration");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    fireEvent.change(field(say("colExpiry")), { target: { value: "2027-06-30" } });
    await press(user, "Save");
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(mockApi.callsOf("post")).toMatchObject([
      {
        path: "/tech-standards/s1/exceptions",
        body: {
          card_id: "a1",
          product_id: "p1",
          product_version: "8",
          usage_role: "runtime",
          environment: "prod",
          justification: "Migration",
          compensating_controls: null,
          expiry_date: "2027-06-30",
        },
      },
    ]);
  });

  it("leaves the choice open when a use runs in several environments", async () => {
    const { user } = open({ deployments: [{ ...USE, environments: ["prod", "test"] }] });
    await press(user, say("use.requestException"));
    expect(field(say("scope.environment"))).not.toHaveTextContent("Production");
    await choose(user, say("scope.environment"), "Testing");
    expect(field(say("scope.environment"))).toHaveTextContent("Testing");
  });

  it("records the check as an assessment, and says so", async () => {
    const { user } = open();
    await press(user, say("use.record"));
    await user.type(field(say("name")), "Q4 check");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await user.type(field(say("use.recordScope")), "All");
    await press(user, "Save");
    expect(await screen.findByText(say("use.recorded"))).toBeInTheDocument();
    expect(mockApi.callsOf("post")).toMatchObject([
      { path: "/architecture-assessments/from-standards-check", body: { title: "Q4 check", scope: "All" } },
    ]);
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("keeps the form when it is refused", async () => {
    mockApi.fail("post", /./, 409, "Taken");
    const { user } = open();
    await press(user, say("use.record"));
    await user.type(field(say("name")), "N");
    await user.type(field(say("use.recordScope")), "S");
    await press(user, "Save");
    expect(await within(screen.getByRole("dialog")).findByRole("alert")).toBeInTheDocument();
    expect(field(say("name"))).toHaveValue("N");
  });

  it("offers a reader no step", () => {
    open({ canRequest: false, canRecord: false });
    expect(screen.queryByRole("button", { name: named(say("use.requestException")) })).toBeNull();
    expect(screen.queryByRole("button", { name: named(say("use.record")) })).toBeNull();
  });

  it("shows fifty uses at a time", async () => {
    const many = Array.from({ length: 51 }, (_, i) => ({ ...USE, asset: { ...USE.asset, id: `a${i}`, name: `App ${i}` } }));
    const { user } = open({ deployments: many });
    expect(tables()[0]).toHaveLength(51);
    await user.click(screen.getByRole("button", { name: /next page/i }));
    expect(tables()[0].slice(1).map((r) => r[0])).toEqual(["App 50"]);
  });
});

describe("TechnologyUseMatrix", () => {
  const serve = (deployments: TechnologyDeployment[], assessment = OK) =>
    mockApi.on("get", "/tech-standards/compliance-scan", { deployments, results: RESULTS, assessment });

  it("groups by product, applications apart from infrastructure", async () => {
    serve([USE, UNKNOWN, { ...USE, asset: { id: "h2", name: "Node", type: "Server" }, result: "compliant" }]);
    renderWithProviders(<TechnologyUseMatrix />);
    await screen.findByText("Languages · 8");
    expect(tables()[0].slice(1)).toEqual([
      ["Agent", "—", `Host · ${say("result.not_assessed")}`],
      ["JavaLanguages · 8", `Portal · Runtime · ${say("result.non_compliant")}`, `Node · Runtime · ${say("result.compliant")}`],
    ]);
    expect(screen.getByText(say("use.compliance", { pct: 0 }))).toBeInTheDocument();
  });

  it("shows no percentage when the check did not run", async () => {
    serve([USE], { status: "unavailable", compliance_pct: 100 } as never);
    renderWithProviders(<TechnologyUseMatrix />);
    expect(await screen.findByText(say("scanNotAssessed"))).toBeInTheDocument();
  });

  it("says when there is nothing, and when it failed", async () => {
    serve([]);
    const view = renderWithProviders(<TechnologyUseMatrix />);
    expect(await screen.findByText(say("use.empty"))).toBeInTheDocument();
    view.unmount();
    mockApi.fail("get", "/tech-standards/compliance-scan", 500);
    renderWithProviders(<TechnologyUseMatrix />);
    expect(await screen.findByRole("alert")).toHaveTextContent("failed");
  });
});

describe("StandardScopeEditor", () => {
  const seen = vi.fn();
  function Editor({ start, readOnly }: { start: StandardScope[]; readOnly?: boolean }) {
    const [scopes, setScopes] = useState(start);
    return (
      <StandardScopeEditor
        scopes={scopes}
        readOnly={readOnly}
        onChange={(next) => {
          seen(next);
          setScopes(next);
        }}
      />
    );
  }
  const last = () => seen.mock.calls.slice(-1)[0][0];
  beforeEach(() => seen.mockClear());

  it("fills a scope, a product or a category but not both", async () => {
    const { user } = renderWithProviders(<Editor start={[]} />);
    expect(screen.getByText(say("scope.none"))).toBeInTheDocument();
    await press(user, say("scope.add"));
    await waitFor(() => expect(mockApi.callsOf("get")).toHaveLength(1));
    await choose(user, say("scope.category"), "Languages");
    expect(screen.getByRole("button", { name: `pick ${say("scope.product")}` })).toBeDisabled();
    await choose(user, say("scope.category"), "—");
    await press(user, `pick ${say("scope.product")}`);
    expect(field(say("scope.category"))).toHaveAttribute("aria-disabled", "true");
    await user.type(field(say("scope.versionFrom")), "8");
    await user.type(field(say("scope.versionTo")), "9");
    await choose(user, say("scope.role"), "Runtime");
    await choose(user, say("scope.environment"), "Testing");
    fireEvent.change(field(say("scope.validFrom")), { target: { value: "2026-01-01" } });
    fireEvent.change(field(say("scope.validTo")), { target: { value: "2027-01-01" } });
    await user.click(screen.getByLabelText(say("scope.excluded")));
    expect(last()).toEqual([
      {
        product: { id: "picked-card", name: "Picked card", type: "TechnologyProduct" },
        product_category: null,
        version_from: "8",
        version_to: "9",
        usage_role: "runtime",
        environment: "test",
        valid_from: "2026-01-01",
        valid_to: "2027-01-01",
        excluded: true,
      },
    ]);
    await user.clear(field(say("scope.versionTo")));
    expect(last()[0].version_to).toBeNull();
    await press(user, say("scope.remove"));
    expect(last()).toEqual([]);
  });

  it("changes nothing for a reader", () => {
    const scope = { product: null, product_category: null, version_from: "1", version_to: null, usage_role: null, environment: null, valid_from: null, valid_to: null, excluded: false };
    renderWithProviders(<Editor start={[scope]} readOnly />);
    expect(field(say("scope.versionFrom"))).toBeDisabled();
    expect(screen.queryByRole("button", { name: named(say("scope.add")) })).toBeNull();
    expect(screen.queryByRole("button", { name: named(say("scope.remove")) })).toBeNull();
  });
});

describe("the standards page", () => {
  const STANDARD = { id: "s1", name: "Java standard", category: "lang", status: "preferred", standard_body: null, mandate: "mandatory", review_date: null, spec_url: null, trm_code: null, tech_category: null };
  const SCOPE = { product: { id: "p1", name: "Java", type: "TechnologyProduct" }, product_category: null, version_from: "17", version_to: null, usage_role: null, environment: null, valid_from: null, valid_to: null, excluded: false };
  beforeEach(() => {
    mockApi.on("get", "/tech-standards/radar", {
      categories: ["lang"],
      category_options: OPTIONS.categories,
      statuses: ["preferred"],
      matrix: { lang: { preferred: [STANDARD] } },
      summary: { total: 1, by_status: { preferred: 1 }, open_exceptions: 0 },
    });
    mockApi.on("get", "/tech-standards/exceptions", []);
    mockApi.on("get", "/tech-standards/compliance-scan", { deployments: [USE], results: RESULTS, assessment: OK, summary: {}, violations: [] });
    mockApi.on("get", "/tech-standards/s1/scopes", [SCOPE]);
  });
  const open = () => renderWithProviders(<TechnologyStandardsRadar />, { user: userWith("tech_standards.view", "tech_standards.manage") });

  it("opens a standard with its scopes and saves both", async () => {
    const { user } = open();
    await user.click((await screen.findAllByText("Java standard"))[0]);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByDisplayValue("17")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: /save/i }));
    await waitFor(() =>
      expect(mockApi.callsOf("put")).toMatchObject([
        { path: "/tech-standards/s1/scopes", body: { scopes: [{ product_id: "p1", version_from: "17", excluded: false }] } },
      ]),
    );
    expect(mockApi.callsOf("patch")).toMatchObject([{ path: "/tech-standards/s1", body: { name: "Java standard", category: "lang" } }]);
    expect(mockApi.callsOf("put")[0].body).not.toHaveProperty("scopes.0.product");
  });

  it("a new standard is created once, also when its scopes are refused first", async () => {
    mockApi.fail("put", "/tech-standards/made/scopes", 422, "bad");
    const { user } = open();
    await screen.findAllByText("Java standard");
    await press(user, say("newStandard"));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getAllByRole("textbox")[0], "Python");
    await user.click(within(dialog).getByRole("button", { name: /save|create/i }));
    expect(await within(dialog).findByText(/failed/)).toBeInTheDocument();
    mockApi.on("put", "/tech-standards/made/scopes", {});
    await user.click(within(dialog).getByRole("button", { name: /save|create/i }));
    await waitFor(() => expect(mockApi.callsOf("put")).toHaveLength(2));
    expect(mockApi.callsOf("post")).toMatchObject([{ path: "/tech-standards", body: { name: "Python", status: "not_assessed" } }]);
    expect(mockApi.callsOf("patch").map((c) => c.path)).toEqual(["/tech-standards/made"]);
  });
});

describe("the classification on a product card", () => {
  it("lists the scopes that name the product", async () => {
    mockApi.on("get", "/tech-standards/for-product/p1", {
      status: "varies",
      scopes: [
        { standard: { id: "s", name: "Java standard", status: "preferred" }, by_category: true, version_from: "17", version_to: null, usage_role: "runtime", environment: "prod", excluded: true },
        { standard: { id: "s2", name: "Old Java", status: "prohibited" }, by_category: false, version_from: null, version_to: null, usage_role: null, environment: null, excluded: false },
      ],
    });
    renderWithProviders(<ProductClassificationSection cardId="p1" />);
    expect(await screen.findByText([say("scope.byCategory"), "17 – …", "Runtime", "Production", say("scope.excluded")].join(" · "))).toBeInTheDocument();
    for (const text of ["Java standard", "Old Java", say("status.varies"), say("status.preferred"), say("status.prohibited")])
      expect(screen.getByText(text)).toBeInTheDocument();
  });
});
