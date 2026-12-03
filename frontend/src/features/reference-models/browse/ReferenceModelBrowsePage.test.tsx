import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { useLocation } from "react-router";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
// The poster, coverage view and both dialogs have their own suites; here they
// only report what they were given and hand back a selection or a save.
vi.mock("./ReferenceModelPoster", () => ({
  default: ({ items, onSelect }: { items: { id: string }[]; onSelect: (id: string) => void }) => (
    <div>
      poster:{items.length}
      <button onClick={() => onSelect("i2")}>poster pick</button>
    </div>
  ),
}));
vi.mock("./ReferenceModelCoverage", () => ({
  default: ({ query, onSelect }: { query: string; onSelect: (id: string) => void }) => (
    <div>
      coverage:{query}
      <button onClick={() => onSelect("i1")}>coverage pick</button>
    </div>
  ),
}));
vi.mock("./MappingDialog", () => ({
  default: ({
    open,
    editing,
    excludeCardIds,
    onSaved,
    onClose,
  }: {
    open: boolean;
    editing: { name: string } | null;
    excludeCardIds: string[];
    onSaved: () => void;
    onClose: () => void;
  }) =>
    open ? (
      <div>
        mapping:{editing ? editing.name : "new"}:{excludeCardIds.join(",")}
        <button onClick={onSaved}>mapping saved</button>
        <button onClick={onClose}>mapping close</button>
      </div>
    ) : null,
}));
vi.mock("./RelationshipDialog", () => ({
  default: ({
    open,
    excludeTargetIds,
    onSaved,
    onClose,
  }: {
    open: boolean;
    excludeTargetIds: string[];
    onSaved: () => void;
    onClose: () => void;
  }) =>
    open ? (
      <div>
        relationship:{excludeTargetIds.join(",")}
        <button onClick={onSaved}>relationship saved</button>
        <button onClick={onClose}>relationship close</button>
      </div>
    ) : null,
}));

import { mockApi } from "@/test/apiMock";
import { renderWithProviders, userWith } from "@/test/render";
import ReferenceModelBrowsePage from "./ReferenceModelBrowsePage";

function item(over: Record<string, unknown>) {
  return {
    id: "i1",
    model_id: "m1",
    parent_id: null,
    code: "BRM-1",
    name: "Services",
    name_ar: null,
    description: null,
    sort_order: 0,
    mapped_direct: 2,
    mapped_total: 3,
    ...over,
  };
}

const SUMMARY = {
  model: {
    id: "m1",
    domain: "business",
    name: "National BRM",
    name_ar: null,
    description: "The national model",
    version: "2.0",
    source: "national",
    status: "published",
  },
  card_type: "BusinessCapability",
  code_field: "brmCode",
  items: [
    item({}),
    item({ id: "i2", parent_id: "i1", code: "BRM-1.1", name: "Licensing", name_ar: "ترخيص",
      description: "Issue licences", mapped_direct: 0, mapped_total: 1 }),
    item({ id: "i3", parent_id: "i2", code: "BRM-1.1.1", name: "Permits",
      mapped_direct: 0, mapped_total: 0 }),
    item({ id: "i4", parent_id: "gone", code: "BRM-2", name: "Orphan root",
      mapped_direct: 0, mapped_total: 0 }),
  ],
  totals: { total_items: 4, covered_items: 1, mapped_cards: 5, unmatched_cards: 2,
    uncoded_cards: 7 },
};

const CARDS = {
  cards: [
    { id: "c1", name: "Permit portal", code: "BRM-1", source: "mapping", mapping_id: "map1",
      mapping_type: "primary", mapping_status: "proposed", confidence: 80 },
    { id: "c2", name: "Legacy desk", code: null, source: "code", mapping_id: null,
      mapping_type: "historical", mapping_status: "confirmed", confidence: null },
  ],
};

const RELS = {
  item: null,
  outgoing: [
    { id: "r1", direction: "outgoing", relationship_type: "supports", description: "Feeds it",
      source_item: { id: "i1", code: "BRM-1", name: "Services", model_domain: "business" },
      target_item: { id: "x1", code: "ARM-1", name: "Case system", model_domain: "applications" } },
    { id: "r2", direction: "outgoing", relationship_type: "consumes", description: null,
      source_item: { id: "i1", code: "BRM-1", name: "Services", model_domain: "business" },
      target_item: null },
  ],
  incoming: [
    { id: "r3", direction: "incoming", relationship_type: "aligns_with", description: null,
      source_item: { id: "x2", code: "Q", name: "Other thing", model_domain: null },
      target_item: { id: "i1", code: "BRM-1", name: "Services", model_domain: "business" } },
  ],
};

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="loc">{loc.pathname + loc.search}</div>;
}

function render(route = "/reference-models/business", user = userWith("reference_models.manage")) {
  return renderWithProviders(
    <>
      <ReferenceModelBrowsePage />
      <LocationProbe />
    </>,
    {
      route,
      user,
      routes: [
        { path: "/reference-models/:domain" },
        { path: "*", element: <LocationProbe /> },
      ],
    },
  );
}

beforeEach(() => {
  mockApi.reset();
  mockApi.on("get", "/reference-models/active?domain=business", { model: SUMMARY.model });
  mockApi.on("get", "/reference-models/m1/summary", SUMMARY);
  mockApi.on("get", /^\/reference-models\/m1\/items\/\w+\/cards$/, CARDS);
  mockApi.on("get", /^\/reference-models\/items\/\w+\/relationships$/, RELS);
  mockApi.on("get", "/reference-models/m1/unmapped-inventory", {
    cards: [
      { id: "u1", name: "Stray app", code: "BRM-9" },
      { id: "u2", name: "No code app", code: null },
    ],
  });
  mockApi.on("delete", /^\/reference-models\//, {});
});

const loc = () => screen.getAllByTestId("loc")[0].textContent;

describe("ReferenceModelBrowsePage", () => {
  it("rejects an unknown domain and goes back to the models", async () => {
    const { user } = render("/reference-models/nonsense");
    expect(screen.getByText("Unknown reference model domain.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "All reference models" }));
    expect(loc()).toBe("/reference-models");
  });

  it("says when the domain has no published model, offering Manage to managers", async () => {
    mockApi.on("get", "/reference-models/active?domain=business", { model: null });
    const { user, unmount } = render();
    expect(await screen.findByText(/No published reference model/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Manage models" }));
    expect(loc()).toBe("/reference-models/manage");
    unmount();

    render("/reference-models/business", userWith("reference_models.view"));
    expect(await screen.findByText(/No published reference model/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Manage models" })).not.toBeInTheDocument();
  });

  it("shows an error when the model or its summary cannot load", async () => {
    mockApi.fail("get", "/reference-models/m1/summary", 500);
    const { unmount } = render();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    unmount();

    mockApi.fail("get", "/reference-models/active?domain=business", 500);
    render();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  it("shows the model header and the poster by default", async () => {
    const { user } = render();
    expect(await screen.findByText("National BRM")).toBeInTheDocument();
    expect(screen.getByText("v2.0")).toBeInTheDocument();
    expect(screen.getByText("The national model")).toBeInTheDocument();
    expect(screen.getByText("25%")).toBeInTheDocument();
    expect(screen.getByText("poster:4")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "poster pick" }));
    expect(loc()).toContain("selected=i2");
    // The item drawer is open now; Escape closes it before the header is reachable.
    await user.keyboard("{Escape}");
    await waitFor(() => expect(loc()).not.toContain("selected="));
    await user.click(await screen.findByRole("button", { name: /Manage models/ }));
    expect(loc()).toBe("/reference-models/manage");
  });

  it("shows the tree, collapses a branch and keeps a match's ancestors when searching", async () => {
    const { user } = render("/reference-models/business?view=tree");
    expect(await screen.findByText("Permits")).toBeInTheDocument();
    expect(screen.getByText("Orphan root")).toBeInTheDocument();
    const servicesRow = screen.getByText("Services").parentElement!;
    await user.click(within(servicesRow).getByRole("button"));
    expect(screen.queryByText("Licensing")).not.toBeInTheDocument();
    await user.click(within(servicesRow).getByRole("button"));
    expect(screen.getByText("Licensing")).toBeInTheDocument();

    await user.type(screen.getByPlaceholderText("Search code or name…"), "perm");
    await waitFor(() => expect(screen.queryByText("Orphan root")).not.toBeInTheDocument());
    expect(screen.getByText("Services")).toBeInTheDocument();
    expect(screen.getByText("Permits")).toBeInTheDocument();
    await user.clear(screen.getByPlaceholderText("Search code or name…"));
    await user.type(screen.getByPlaceholderText("Search code or name…"), "zzz");
    expect(await screen.findByText("No items match your search.")).toBeInTheDocument();
    await user.clear(screen.getByPlaceholderText("Search code or name…"));
    expect(loc()).not.toContain("q=");

    await user.click(screen.getByText("Permits"));
    expect(loc()).toContain("selected=i3");
  });

  it("lists items in a table with level, parent and coverage, filtered by search", async () => {
    const { user } = render("/reference-models/business?view=table&q=%D8%AA%D8%B1%D8%AE");
    // An Arabic name matches the search.
    const row = (await screen.findByText("Licensing")).closest("tr")!;
    expect(within(row).getByText("2")).toBeInTheDocument();
    expect(within(row).getByText("Services")).toBeInTheDocument();
    expect(within(row).getByText("Via children")).toBeInTheDocument();
    expect(screen.queryByText("Permits")).not.toBeInTheDocument();
    await user.clear(screen.getByPlaceholderText("Search code or name…"));
    const root = (await screen.findByText("Orphan root")).closest("tr")!;
    expect(within(root).getByText("—")).toBeInTheDocument();
    expect(within(root).getByText("Not mapped")).toBeInTheDocument();
    expect(screen.getAllByText("Mapped").length).toBeGreaterThan(0);
    await user.click(root);
    expect(loc()).toContain("selected=i4");
  });

  it("switches views from the toolbar, back to the map", async () => {
    const { user } = render();
    await screen.findByText("poster:4");
    await user.click(screen.getByRole("button", { name: /Coverage/ }));
    expect(await screen.findByText("coverage:")).toBeInTheDocument();
    expect(loc()).toContain("view=coverage");
    await user.click(screen.getByRole("button", { name: /grid_view/ }));
    expect(loc()).not.toContain("view=");
    await user.click(screen.getByRole("button", { name: /Coverage/ }));
    await user.click(await screen.findByRole("button", { name: "coverage pick" }));
    expect(loc()).toContain("selected=i1");
  });

  it("lists unmapped inventory and filters it", async () => {
    const { user } = render("/reference-models/business?view=unmapped");
    expect(await screen.findByText("Stray app")).toBeInTheDocument();
    expect(screen.getByText(/2 card\(s\) of this type are not mapped/)).toBeInTheDocument();
    expect(screen.getByText("Stray app").closest("a")).toHaveAttribute("href", "/cards/u1");
    await user.type(screen.getByPlaceholderText("Search code or name…"), "brm-9");
    await waitFor(() => expect(screen.queryByText("No code app")).not.toBeInTheDocument());
    await user.type(screen.getByPlaceholderText("Search code or name…"), "x");
    expect(await screen.findByText("Every card of this type is mapped.")).toBeInTheDocument();
  });

  it("treats unloadable unmapped inventory as empty", async () => {
    mockApi.fail("get", "/reference-models/m1/unmapped-inventory", 500);
    render("/reference-models/business?view=unmapped");
    expect(await screen.findByText("Every card of this type is mapped.")).toBeInTheDocument();
  });

  it("opens an item's panel with its cards and relationships, and unmaps and unlinks", async () => {
    const { user } = render("/reference-models/business?selected=i1");
    const drawer = (await screen.findByText("Permit portal")).closest(
      ".MuiDrawer-paper",
    ) as HTMLElement;
    const d = within(drawer);
    expect(d.getByText("Mapped inventory (2)")).toBeInTheDocument();
    expect(d.getByText("Proposed")).toBeInTheDocument();
    expect(d.getByText("80%")).toBeInTheDocument();
    expect(d.getByText("Historical")).toBeInTheDocument();
    expect(d.getByText(/Includes cards mapped to child components via the brmCode/))
      .toBeInTheDocument();
    expect(d.getByRole("link", { name: /View in inventory/ })).toHaveAttribute(
      "href",
      "/inventory?type=BusinessCapability&attr_brmCode=BRM-1",
    );
    expect(await d.findByText("Case system")).toBeInTheDocument();
    expect(d.getByText("Feeds it")).toBeInTheDocument();
    expect(d.getByText("ARM")).toBeInTheDocument();
    expect(d.getByText("Other thing")).toBeInTheDocument();
    expect(d.getByText("Aligns with")).toBeInTheDocument();

    const portal = d.getByText("Permit portal").closest(".MuiPaper-root") as HTMLElement;
    const [, unmap] = within(portal).getAllByRole("button");
    await user.click(unmap);
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual(
        expect.objectContaining({ method: "delete", path: "/reference-models/mappings/map1" }),
      ),
    );
    // The summary reloads after a mapping change.
    await waitFor(() =>
      expect(mockApi.calls.filter((c) => c.path === "/reference-models/m1/summary").length)
        .toBeGreaterThan(1),
    );

    const rel = (await d.findByText("Case system")).closest(".MuiPaper-root") as HTMLElement;
    await user.click(within(rel).getByRole("button"));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual(
        expect.objectContaining({ method: "delete", path: "/reference-models/relationships/r1" }),
      ),
    );

    await user.click(d.getAllByRole("button").find((b) => b.textContent === "close")!);
    await waitFor(() => expect(loc()).not.toContain("selected="));
  });

  it("opens the mapping and relationship dialogs and refreshes after a save", async () => {
    const { user } = render("/reference-models/business?selected=i1");
    const drawer = (await screen.findByText("Permit portal")).closest(
      ".MuiDrawer-paper",
    ) as HTMLElement;
    const d = within(drawer);
    await d.findByText("Case system");

    await user.click(d.getByRole("button", { name: /Map a card/ }));
    expect(await screen.findByText("mapping:new:c1")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "mapping close" }));
    const portal = d.getByText("Permit portal").closest(".MuiPaper-root") as HTMLElement;
    await user.click(within(portal).getAllByRole("button")[0]);
    expect(await screen.findByText("mapping:Permit portal:c1")).toBeInTheDocument();
    const before = mockApi.calls.filter((c) => c.path.endsWith("/items/i1/cards")).length;
    await user.click(screen.getByRole("button", { name: "mapping saved" }));
    await waitFor(() =>
      expect(mockApi.calls.filter((c) => c.path.endsWith("/items/i1/cards")).length)
        .toBeGreaterThan(before),
    );

    await user.click(d.getByRole("button", { name: /Add relationship/ }));
    expect(await screen.findByText("relationship:i1,i1,x1,i1,x2,i1")).toBeInTheDocument();
    const relCalls = mockApi.calls.filter((c) => c.path.endsWith("/relationships")).length;
    await user.click(screen.getByRole("button", { name: "relationship saved" }));
    await waitFor(() =>
      expect(mockApi.calls.filter((c) => c.path.endsWith("/relationships")).length)
        .toBeGreaterThan(relCalls),
    );
    await user.click(screen.getByRole("button", { name: "relationship close" }));
    expect(screen.queryByText(/^relationship:/)).not.toBeInTheDocument();
  });

  it("shows a read-only panel with empty lists when nothing is mapped or linked", async () => {
    mockApi.fail("get", /^\/reference-models\/m1\/items\/\w+\/cards$/, 500);
    mockApi.fail("get", /^\/reference-models\/items\/\w+\/relationships$/, 500);
    render("/reference-models/business?selected=i2", userWith("reference_models.view"));
    expect(await screen.findByText(/No inventory cards are mapped/)).toBeInTheDocument();
    expect(await screen.findByText("No relationships yet.")).toBeInTheDocument();
    expect(screen.getByText("Issue licences")).toBeInTheDocument();
    expect(screen.getByText("ترخيص")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Map a card/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add relationship/ })).not.toBeInTheDocument();
  });
});
