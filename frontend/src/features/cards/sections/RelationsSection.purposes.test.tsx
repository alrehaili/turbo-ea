/**
 * The Relations section of a metamodel whose relation types carry a purpose:
 * headings, one table for a project's changes, and adding by card first.
 */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import "@/i18n";
import { api } from "@/api/client";
import RelationsSection, { SUMMARY_LIMIT } from "./RelationsSection";

vi.mock("@/hooks/AuthContext", () => ({
  useOptionalAuthUser: () => null,
  useAuthContext: () => ({ user: { id: "u1", permissions: { "*": true } } }),
}));
vi.mock("@/api/client", async (original) => ({
  ...(await original<typeof import("@/api/client")>()),
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
const mm = vi.hoisted(() => ({ types: [] as object[], relationTypes: [] as object[] }));
vi.mock("@/hooks/useMetamodel", () => ({
  useMetamodel: () => ({
    ...mm,
    getType: (key: string) => mm.types.find((x) => (x as { key: string }).key === key),
  }),
}));

const ACTION = {
  key: "changeAction",
  label: "Change Action",
  type: "single_select",
  required: true,
  options: [
    { key: "create", label: "Create" },
    { key: "retire", label: "Retire" },
  ],
};
const EVIDENCE = { key: "evidence", label: "Evidence", type: "text" };

const rt = (key: string, source: string, label: string, target: string, extra: object = {}) => ({
  key,
  label,
  reverse_label: `${label} (reverse)`,
  description: `Meaning of ${label}`,
  source_type_key: source,
  target_type_key: target,
  cardinality: "n:m",
  attributes_schema: [],
  source_visible: true,
  target_visible: true,
  source_mandatory: false,
  target_mandatory: false,
  sort_order: 0,
  ...extra,
});

const link = (id: string, type: string, target: object & { id: string }, extra: object = {}) => ({
  id,
  type,
  source_id: "p1",
  target_id: target.id,
  source: { id: "p1", type: "Project", name: "Renewal" },
  target,
  ...extra,
});
const PORTAL = { id: "a1", type: "Application", name: "Portal" };
const SERVER = { id: "s1", type: "Server", name: "Host 7" };

let stored: object[];

beforeEach(() => {
  vi.clearAllMocks();
  mm.types = ["Project", "Server", "Application"].map((key, sort_order) => ({
    key,
    label: key,
    sort_order,
    color: "#0f7eb5",
    subtypes: [],
    has_successors: key === "Project",
  }));
  const change = { purpose: "change", attributes_schema: [ACTION, EVIDENCE] };
  mm.relationTypes = [
    rt("chApp", "Project", "Changes", "Application", change),
    rt("chServer", "Project", "Changes", "Server", change),
    rt("uses", "Project", "Uses", "Application", { purpose: "use" }),
    rt("owns", "Project", "Owns", "Application", {
      purpose: "ownership",
      max_targets_per_source: 1,
    }),
  ];
  stored = [
    link("r1", "chApp", PORTAL, {
      attributes: { changeAction: "retire", evidence: "https://evidence.test/1" },
    }),
    link("r2", "chServer", SERVER, { attributes: { changeAction: "create" } }),
    link("r3", "uses", PORTAL),
  ];
  vi.mocked(api.get).mockImplementation(async (url: string) =>
    url.startsWith("/relations") ? stored : { items: [PORTAL, SERVER], total: 2 },
  );
});

const show = (props: object = {}) =>
  render(<RelationsSection fsId="p1" cardTypeKey="Project" initialExpanded {...props} />, {
    wrapper: MemoryRouter,
  });

const pick = async (name: string) => {
  const user = userEvent.setup();
  await user.click(await screen.findByRole("combobox", { name: "Card to link" }));
  await user.click(await screen.findByRole("option", { name: new RegExp(name) }));
  return user;
};

describe("a card whose relation types carry a purpose", () => {
  it("lists the links under the purpose and a project's changes in one table", async () => {
    show();
    const table = await screen.findByRole("table");
    expect(screen.getAllByRole("heading", { level: 4 }).map((h) => h.textContent)).toEqual([
      "Use and integration",
      "Architecture changes",
    ]);
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows[0]).toHaveTextContent(/Host 7.*Server.*Create.*Not set/);
    expect(rows[1]).toHaveTextContent(/Portal.*Application.*Retire/);
    expect(within(rows[1]).getByRole("link", { name: "https://evidence.test/1" })).toBeVisible();
    // Every change type shares the verb, so it takes no column.
    expect(within(table).queryByText("Changes")).not.toBeInTheDocument();
  });

  it("names the verb when the changes do not share one", async () => {
    mm.relationTypes = [
      ...mm.relationTypes,
      rt("improves", "Project", "Improves", "Server", { purpose: "change" }),
    ];
    stored = [...stored, link("r4", "improves", SERVER)];
    show();
    expect(await screen.findByRole("cell", { name: "Improves" })).toBeInTheDocument();
  });

  it("edits a change in place and removes one with an undo", async () => {
    const user = userEvent.setup();
    vi.mocked(api.patch).mockResolvedValue({ ...stored[1], attributes: { evidence: "Doc 9" } });
    vi.mocked(api.delete).mockResolvedValue(undefined);
    show();
    const row = (await screen.findByText("Host 7")).closest("tr") as HTMLElement;
    await user.click(within(row).getByRole("button", { name: /details|attributes/i }));
    await user.type(screen.getByRole("textbox", { name: "Evidence" }), "Doc 9");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(api.patch).toHaveBeenCalledWith("/relations/r2", {
      attributes: { changeAction: "create", evidence: "Doc 9" },
    });
    expect(await within(row).findByText("Doc 9")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Save" })).toBeNull());
    await user.click(within(row).getByRole("button", { name: "Remove" }));
    expect(api.delete).toHaveBeenCalledWith("/relations/r2");
    expect(await screen.findByRole("button", { name: "Undo" })).toBeInTheDocument();
  });

  it("is read-only for a reader", async () => {
    show({ canManageRelations: false });
    const table = await screen.findByRole("table");
    expect(within(table).queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add Change$/ })).not.toBeInTheDocument();
  });

  it("adds by card first and offers only the relationships that fit", async () => {
    vi.mocked(api.post).mockResolvedValue(link("r9", "owns", PORTAL));
    show();
    await userEvent.click(await screen.findByRole("button", { name: /Add Relation$/ }));
    expect(screen.getByText(/replacements under Lineage/)).toBeInTheDocument();
    const user = await pick("Portal");
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect(screen.getByRole("radio", { name: /Uses Portal/ })).toBeDisabled();
    expect(screen.getByText("Meaning of Owns")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: /Owns Portal/ }));
    await user.click(screen.getByRole("button", { name: "Add" }));
    expect(api.post).toHaveBeenCalledWith("/relations", {
      type: "owns",
      source_id: "p1",
      target_id: "a1",
    });
    expect(await screen.findByText("Owns Portal")).toBeInTheDocument();
  });

  it("does not offer a side that is full", async () => {
    stored = [link("r5", "owns", { id: "a2", type: "Application", name: "Billing" })];
    show();
    await userEvent.click(await screen.findByRole("button", { name: /Add Relation$/ }));
    await pick("Portal");
    expect(screen.getByRole("radio", { name: /Owns Portal/ })).toBeDisabled();
    expect(screen.getByText(/most links of this kind it may have \(1\)/)).toBeInTheDocument();
  });

  it("asks for the required details of a change, and shows why one is refused", async () => {
    stored = [link("r1", "chApp", PORTAL)];
    vi.mocked(api.post).mockRejectedValue(new Error("Refused"));
    show();
    await userEvent.click(await screen.findByRole("button", { name: /Add Change$/ }));
    const user = await pick("Host 7");
    // The only change type for a server is chosen for the reader.
    expect(screen.getByRole("radio", { name: /Changes Host 7/ })).toBeChecked();
    const add = screen.getByRole("button", { name: "Add" });
    expect(add).toBeDisabled();
    await user.click(screen.getByRole("combobox", { name: "Change Action" }));
    await user.click(await screen.findByRole("option", { name: "Create" }));
    await user.click(add);
    expect(api.post).toHaveBeenCalledWith(
      "/relations",
      expect.objectContaining({ type: "chServer", attributes: { changeAction: "create" } }),
    );
    expect(await screen.findByText("Refused")).toBeInTheDocument();
  });

  it("still adds by relationship type, grouped the same way", async () => {
    show();
    await userEvent.click(await screen.findByRole("button", { name: /By Relationship Type$/ }));
    const menu = screen.getByRole("menu");
    expect(within(menu).getByText("Ownership and responsibility")).toBeInTheDocument();
    await userEvent.click(within(menu).getByRole("menuitem", { name: /Application — Owns/ }));
    expect(await screen.findByText(/Application · Owns/)).toBeInTheDocument();
  });

  it("changes nothing for types without a purpose", async () => {
    mm.relationTypes = [rt("uses", "Project", "Uses", "Application")];
    show();
    expect(await screen.findByText("Portal")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 4 })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /By Relationship Type$/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /Add Relation$/ }));
    expect(screen.getByRole("menuitem", { name: /Application — Uses/ })).toBeInTheDocument();
  });
});

describe("the summary above the lists", () => {
  it("names each group with its count and moves to the one picked", async () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    show();
    const summary = await screen.findByTestId("relations-summary");
    const entries = within(summary).getAllByRole("button");
    expect(entries.map((e) => e.textContent)).toEqual([
      "Uses Application (1)",
      "Architecture changes (2)",
    ]);
    await userEvent.click(entries[1]);
    expect(scrolled).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toHaveAttribute("id", "card-relation-changes");
  });

  it("names the largest groups first and the rest on request", async () => {
    const names = Array.from({ length: SUMMARY_LIMIT + 2 }, (_, i) => `verb${i}`);
    mm.relationTypes = names.map((n) => rt(n, "Project", n, "Application"));
    // The last type has two links, every other one has one.
    stored = [
      ...names.map((n, i) => link(`r${i}`, n, { ...PORTAL, id: `a${i}`, name: `App ${i}` })),
      link("extra", names[names.length - 1], { ...PORTAL, id: "ax", name: "App extra" }),
    ];
    show();
    const summary = await screen.findByTestId("relations-summary");
    const texts = () => within(summary).getAllByRole("button").map((e) => e.textContent);
    expect(texts()).toEqual([
      ...names.slice(0, SUMMARY_LIMIT - 1).map((n) => `${n} Application (1)`),
      `${names[names.length - 1]} Application (2)`,
      `Show all (${names.length})`,
    ]);
    const more = within(summary).getByRole("button", { name: /^Show all/ });
    expect(more).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(more);
    expect(texts()).toHaveLength(names.length + 1);
    await userEvent.click(within(summary).getByRole("button", { name: "Show less" }));
    expect(texts()).toHaveLength(SUMMARY_LIMIT + 1);
  });

  it("stays away when one group says it all", async () => {
    stored = [link("r3", "uses", PORTAL)];
    show();
    expect(await screen.findByText("Portal")).toBeInTheDocument();
    expect(screen.queryByTestId("relations-summary")).not.toBeInTheDocument();
  });

  it("opens the dependency map where the page has one", async () => {
    const onOpenMap = vi.fn();
    show({ onOpenMap });
    await userEvent.click(await screen.findByRole("button", { name: /Open dependency map/ }));
    expect(onOpenMap).toHaveBeenCalledTimes(1);
  });

  it("offers no map where there is none", async () => {
    show();
    await screen.findByTestId("relations-summary");
    expect(screen.queryByRole("button", { name: /Open dependency map/ })).not.toBeInTheDocument();
  });
});
