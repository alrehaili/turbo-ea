/**
 * Change Impact Workbench: criticality chips show the metamodel option label
 * (never the raw option key), and the notice for affected cards whose
 * criticality option the shared resolver cannot classify.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));

import { mockApi } from "@/test/apiMock";
import { withMetamodel } from "@/test/hooks";
import { makeCardType } from "@/test/fixtures/metamodel";
import { setSemanticProfile } from "@/lib/semantics";
import ChangeImpactWorkbench from "./ChangeImpactWorkbench";

const CRITICALITY = {
  key: "businessCriticality",
  label: "Business Criticality",
  type: "single_select" as const,
  options: [
    { key: "missionCritical", label: "Mission Critical" },
    { key: "businessCritical", label: "Business Critical" },
    { key: "businessOperational", label: "Business Operational" },
  ],
};

const row = (
  id: string,
  name: string,
  criticality: string | null,
  tier: string | null,
  isCritical: boolean,
) => ({
  id,
  name,
  type: "Application",
  layer: "Application",
  depth: 1,
  path: [name],
  relation_label: "uses",
  criticality,
  criticality_tier: tier,
  is_critical: isCritical,
});

const ROWS = [
  row("b", "Billing", "businessCritical", "business_critical", true),
  row("o", "Back Office", "businessOperational", "operational", false),
  row("x", "Custom Tier", "tierZeroCustom", "unknown", false),
];

const SCOPE = {
  meaning: "connected_context",
  direction: "undirected",
  as_of: "2026-12-06",
  depth: 1,
  relations: "in_effect_on_as_of",
  relations_not_in_effect: 2,
  hidden_types_included: false,
  hidden_type_neighbour_count: 1,
  risks_included: true,
  limitations: ["undirected_connectivity", "change_type_not_modelled"],
};

function result(unclassified: number, extra: Record<string, unknown> = {}) {
  return {
    center: {
      id: "c",
      name: "Core App",
      type: "Application",
      subtype: null,
      layer: "Application",
      criticality: "missionCritical",
    },
    change_type: "retire",
    depth: 1,
    summary: {
      total_affected: ROWS.length,
      by_layer: { Application: ROWS.length },
      by_criticality: {},
      critical_count: 1,
      unclassified_criticality_count: unclassified,
      risk_count: 0,
      initiative_count: 0,
    },
    affected: ROWS,
    by_layer: [{ layer: "Application", count: ROWS.length, cards: ROWS }],
    risks: [],
    initiatives: [],
    ...extra,
  };
}

function renderAt(
  unclassified: number,
  extra: Record<string, unknown> = {},
  url = "/reports/impact?card_id=c&change_type=retire&depth=1",
) {
  mockApi.on("get", "/cards/c", {
    id: "c",
    name: "Core App",
    type: "Application",
  });
  mockApi.on("get", /^\/reports\/impact/, result(unclassified, extra));
  return render(
    <MemoryRouter initialEntries={[url]}>
      <ChangeImpactWorkbench />
    </MemoryRouter>,
  );
}

describe("ChangeImpactWorkbench criticality on GovOrg", () => {
  afterEach(() => setSemanticProfile("nora"));

  it("labels the chip from GovOrg's own field", async () => {
    mockApi.reset();
    setSemanticProfile("govorg");
    withMetamodel([
      makeCardType({
        key: "Application",
        fields_schema: [
          {
            section: "Business",
            fields: [{ ...CRITICALITY, key: "criticality", options: [{ key: "high", label: "High (approved)" }] }],
          },
        ],
      }),
    ]);
    const cards = [row("b", "Billing", "high", "business_critical", true)];
    // The table is drawn from the layers, not from the flat list.
    renderAt(0, { affected: cards, by_layer: [{ layer: "Application", count: 1, cards }] });
    expect(await screen.findByText("High (approved)")).toBeInTheDocument();
  });
});

describe("ChangeImpactWorkbench criticality", () => {
  beforeEach(() => {
    mockApi.reset();
    withMetamodel([
      makeCardType({
        key: "Application",
        label: "Application",
        fields_schema: [{ section: "Business", fields: [CRITICALITY] }],
      }),
    ]);
  });

  it("labels criticality chips from the metamodel option, not the stored key", async () => {
    renderAt(1);
    expect(await screen.findByText("Business Critical")).toBeInTheDocument();
    expect(screen.getByText("Business Operational")).toBeInTheDocument();
    expect(screen.queryByText("businessCritical")).not.toBeInTheDocument();
    // A key the type does not define is shown as stored, never guessed.
    expect(screen.getByText("tierZeroCustom")).toBeInTheDocument();
  });

  it("explains affected cards whose criticality cannot be classified", async () => {
    renderAt(1);
    expect(
      await screen.findByText(
        /1 affected card uses a criticality option this report cannot classify/,
      ),
    ).toBeInTheDocument();
  });

  it("shows no classification notice when every criticality is known", async () => {
    renderAt(0);
    await screen.findByText("Business Critical");
    expect(screen.queryByText(/cannot classify/)).not.toBeInTheDocument();
  });
});

describe("ChangeImpactWorkbench scope", () => {
  beforeEach(() => {
    mockApi.reset();
    withMetamodel([makeCardType({ key: "Application", label: "Application" })]);
  });

  it("states that the result is connected context on a date, and what it left out", async () => {
    renderAt(0, { scope: SCOPE });
    const notice = await screen.findByTestId("impact-scope");
    expect(notice).toHaveTextContent(/Connected context/);
    expect(notice).toHaveTextContent(/in effect on 2026-12-06/);
    expect(notice).toHaveTextContent(/not which cards will fail/);
    expect(notice).toHaveTextContent(/does not change which cards are listed/);
    expect(notice).toHaveTextContent(/2 relations not in effect on this date were not followed/);
    expect(notice).toHaveTextContent(/1 connected card of a hidden card type is not listed/);
    // The headline counts connected cards; it no longer claims they are "affected by" the change.
    expect(screen.getByText("3 cards connected to «Core App»")).toBeInTheDocument();
  });

  it("omits the counts that are zero", async () => {
    renderAt(0, {
      scope: {
        ...SCOPE,
        relations_not_in_effect: 0,
        hidden_type_neighbour_count: 0,
      },
    });
    const notice = await screen.findByTestId("impact-scope");
    expect(notice).not.toHaveTextContent(/not followed/);
    expect(notice).not.toHaveTextContent(/hidden card type/);
  });

  it("says risks are withheld instead of showing zero", async () => {
    const base = result(0);
    renderAt(0, {
      scope: { ...SCOPE, risks_included: false },
      summary: { ...base.summary, risk_count: null },
    });
    expect(await screen.findByText("Not shown: you have no access to risks")).toBeInTheDocument();
  });

  it("sends the analysis date and keeps it in the URL", async () => {
    renderAt(
      0,
      { scope: SCOPE },
      "/reports/impact?card_id=c&change_type=retire&depth=1&as_of=2027-01-31",
    );
    await screen.findByTestId("impact-scope");
    const paths = mockApi.callsOf("get", /^\/reports\/impact/).map((c) => c.path);
    expect(paths.some((p) => p.includes("as_of=2027-01-31"))).toBe(true);
    expect(screen.getByLabelText("Analysis date")).toHaveValue("2027-01-31");
  });

  it("re-runs the analysis when the date changes", async () => {
    renderAt(0, { scope: SCOPE });
    await screen.findByTestId("impact-scope");
    fireEvent.change(screen.getByLabelText("Analysis date"), {
      target: { value: "2028-02-29" },
    });
    await waitFor(() =>
      expect(
        mockApi
          .callsOf("get", /^\/reports\/impact/)
          .some((c) => c.path.includes("as_of=2028-02-29")),
      ).toBe(true),
    );
  });

  it("sends no date when none is chosen, so the server uses today", async () => {
    renderAt(0, { scope: SCOPE });
    await screen.findByTestId("impact-scope");
    const paths = mockApi.callsOf("get", /^\/reports\/impact/).map((c) => c.path);
    expect(paths.length).toBeGreaterThan(0);
    expect(paths.every((p) => !p.includes("as_of"))).toBe(true);
    expect(screen.getByText("Today")).toBeInTheDocument();
  });
});

describe("ChangeImpactWorkbench mode (fix plan Part 03)", () => {
  beforeEach(() => {
    mockApi.reset();
    withMetamodel([makeCardType({ key: "Application", label: "Application" })]);
  });

  const DIRECTED = {
    ...SCOPE,
    meaning: "assessed_dependency_impact",
    mode: "directed",
    direction: "per_relation_type",
    relations_not_in_effect: 0,
    hidden_type_neighbour_count: 0,
    relations_non_propagating: 2,
    relations_unassessed: 1,
    limitations: ["successor_not_assessed"],
  };

  it("sends connected mode by default", async () => {
    renderAt(0, { scope: SCOPE });
    await screen.findByTestId("impact-scope");
    const paths = mockApi.callsOf("get", /^\/reports\/impact/).map((c) => c.path);
    expect(paths.every((p) => p.includes("mode=connected"))).toBe(true);
  });

  it("switches to dependency impact and states what it did not follow", async () => {
    renderAt(0, { scope: DIRECTED });
    await screen.findByTestId("impact-scope");
    fireEvent.click(screen.getByRole("button", { name: "Dependency impact" }));
    await waitFor(() =>
      expect(
        mockApi.callsOf("get", /^\/reports\/impact/).some((c) => c.path.includes("mode=directed")),
      ).toBe(true),
    );
    const notice = screen.getByTestId("impact-scope");
    expect(notice).toHaveTextContent(/2 context-only relations .* were not followed/);
    expect(notice).toHaveTextContent(
      /1 relation of a type whose impact direction is not assessed was not followed/,
    );
    expect(notice).toHaveTextContent(/assessed without its successor/);
  });

  it("starts in dependency impact from the URL", async () => {
    renderAt(
      0,
      { scope: DIRECTED },
      "/reports/impact?card_id=c&change_type=replace&depth=1&mode=directed",
    );
    const notice = await screen.findByTestId("impact-scope");
    expect(notice).toHaveTextContent(/Dependency impact: the cards a change to this card reaches/);
    const paths = mockApi.callsOf("get", /^\/reports\/impact/).map((c) => c.path);
    expect(paths.every((p) => p.includes("mode=directed"))).toBe(true);
  });
});

describe("ChangeImpactWorkbench layer headings", () => {
  beforeEach(() => {
    mockApi.reset();
    withMetamodel([makeCardType({ key: "Application", label: "Application" })]);
  });

  it("names a layer by its registry label in the reader's language", async () => {
    const { invalidateCardTypeCategories } = await import("@/hooks/useCardTypeCategories");
    invalidateCardTypeCategories([
      {
        key: "Application",
        label: "Application layer",
        translations: {},
      } as never,
    ]);
    renderAt(0, { scope: SCOPE });
    expect(await screen.findByText("Application layer")).toBeInTheDocument();
  });

  it("scrolls a wide result table inside its own panel on a narrow screen", async () => {
    renderAt(0, { scope: SCOPE });
    const tables = await screen.findAllByRole("table");
    expect(tables.length).toBeGreaterThan(0);
    for (const table of tables) {
      expect(getComputedStyle(table.parentElement as HTMLElement).overflowX).toBe("auto");
    }
  });
});
