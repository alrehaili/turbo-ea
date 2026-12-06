import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("./ReportShell", () => ({
  default: ({
    title,
    actions,
    toolbar,
    legend,
    children,
    printParams,
  }: {
    title: string;
    actions: ReactNode;
    toolbar: ReactNode;
    legend: ReactNode;
    children: ReactNode;
    printParams: { label: string; value: string }[];
  }) => (
    <div>
      <h1>{title}</h1>
      <div data-testid="params">
        {printParams.map((p) => `${p.label}=${p.value}`).join(";")}
      </div>
      {actions}
      {toolbar}
      {legend}
      {children}
    </div>
  ),
}));
vi.mock("@/hooks/useMetamodel", async () => {
  const f = await import("@/test/fixtures/metamodel");
  const types = [
    f.makeCardType({ key: "Application", label: "Application" }),
    f.makeCardType({ key: "BusinessCapability", label: "Business Capability" }),
    f.makeCardType({ key: "Initiative", label: "Initiative" }),
    f.makeCardType({ key: "Secret", label: "Secret", is_hidden: true }),
  ];
  return { useMetamodel: () => ({ types, relationTypes: [], getType: () => undefined }) };
});

import { mockApi } from "@/test/apiMock";
import { renderWithProviders } from "@/test/render";
import TransformationRoadmap from "./TransformationRoadmap";

const ADHOC = "/roadmaps/data?type=Application&group_by=BusinessCapability";

const DATA = {
  group_by: "BusinessCapability",
  card_type: "Application",
  lanes: [
    {
      id: "l1",
      name: "Finance",
      items: [
        { id: "a1", name: "Billing", type: "Application",
          lifecycle: { plan: "2024-01-01", active: "2024-06-01", endOfLife: "2026-12-31" } },
        { id: "a2", name: "No dates", type: "Application", lifecycle: {} },
      ],
    },
  ],
  ungrouped: [
    { id: "a3", name: "Orphan", type: "Mystery", lifecycle: { phaseIn: "2025-03-01", bogus: "x" } },
  ],
  milestones: [
    { id: "ms1", label: "Go live", target_date: "2025-01-01", color: null },
    { id: "ms2", label: "Bad date", target_date: "not-a-date" },
  ],
};

beforeEach(() => {
  mockApi.reset();
  mockApi.on("get", "/roadmaps", [
    { id: "r1", name: "Board view", config: { type: "Initiative", group_by: "Application" } },
    { id: "r2", name: "Bare", config: {} },
  ]);
  // Routes match last-registered first: the catch-all goes before the specific one.
  mockApi.on("get", /^\/roadmaps\/data\?/, { ...DATA, lanes: [], ungrouped: [] });
  mockApi.on("get", ADHOC, DATA);
  mockApi.on("get", /^\/roadmaps\/r\d\/data$/, DATA);
  mockApi.on("delete", /^\/roadmaps\//, {});
});

afterEach(() => vi.useRealTimers());

async function openSavedMenu(user: ReturnType<typeof renderWithProviders>["user"]) {
  await user.click(screen.getByRole("button", { name: /Saved/ }));
  return screen.findByRole("menu");
}

describe("TransformationRoadmap", () => {
  it("plots lanes, the ungrouped lane, quarter ticks and milestones", async () => {
    renderWithProviders(<TransformationRoadmap />);
    expect(await screen.findByText("Finance")).toBeInTheDocument();
    expect(screen.getByText("Billing")).toBeInTheDocument();
    expect(screen.getByText("No lifecycle data")).toBeInTheDocument();
    expect(screen.getByText("Ungrouped")).toBeInTheDocument();
    expect(screen.getByText("Orphan")).toBeInTheDocument();
    // 2024 → 2026 is at most 20 quarters, so the axis is labelled by quarter.
    expect(screen.getByText("Q1 '25")).toBeInTheDocument();
    expect(screen.getByTestId("params")).toHaveTextContent(
      "Card type=Application;Group by=BusinessCapability",
    );
    // Hidden types are not offered.
    fireEvent.mouseDown(screen.getByLabelText("Card type"));
    const options = await screen.findAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual([
      "Application",
      "BusinessCapability",
      "Initiative",
    ]);
  });

  it("labels a long axis by year", async () => {
    mockApi.on("get", ADHOC, {
      ...DATA,
      lanes: [{ id: "l1", name: "Long", items: [
        { id: "a1", name: "Old", type: "Application",
          lifecycle: { active: "2024-01-01", endOfLife: "2035-01-01" } },
      ] }],
      ungrouped: [],
      milestones: [],
    });
    renderWithProviders(<TransformationRoadmap />);
    expect(await screen.findByText("2030")).toBeInTheDocument();
    expect(screen.queryByText(/^Q1 /)).not.toBeInTheDocument();
  });

  it("draws a card in every lane it belongs to and names the other lanes", async () => {
    const erp = (laneIds: string[]) => ({
      id: "a1", name: "ERP", type: "Application",
      lifecycle: { active: "2025-01-01" }, lane_ids: laneIds,
    });
    mockApi.on("get", ADHOC, {
      ...DATA,
      lanes: [
        { id: "l1", name: "Finance", items: [erp(["l1", "l2"])] },
        { id: "l2", name: "Sales", items: [erp(["l1", "l2"]),
          { id: "a2", name: "CRM", type: "Application",
            lifecycle: { active: "2025-01-01" }, lane_ids: ["l2"] }] },
      ],
      ungrouped: [],
      milestones: [],
      card_count: 2,
      multi_lane_count: 1,
    });
    renderWithProviders(<TransformationRoadmap />);
    expect(await screen.findAllByText("ERP")).toHaveLength(2);
    const chips = screen.getAllByTestId("roadmap-also-in").map((c) => c.textContent);
    expect(chips).toEqual(["Also in Sales", "Also in Finance"]);
    expect(screen.getByTestId("roadmap-multi-lane")).toHaveTextContent(
      "1 of the 2 cards belongs to more than one lane and is drawn in each.",
    );
  });

  it("keeps the newest scope's answer when an older one lands last", async () => {
    let release!: () => void;
    const slow = new Promise<void>((r) => (release = r));
    mockApi.on("get", ADHOC, async () => {
      await slow;
      return { ...DATA, lanes: [{ id: "l9", name: "Stale lane", items: DATA.lanes[0].items }] };
    });
    mockApi.on("get", "/roadmaps/data?type=Initiative&group_by=BusinessCapability", {
      ...DATA,
      lanes: [{ id: "l8", name: "Fresh lane", items: DATA.lanes[0].items }],
      ungrouped: [],
    });
    const { user } = renderWithProviders(<TransformationRoadmap />);
    fireEvent.mouseDown(screen.getByLabelText("Card type"));
    await user.click(await screen.findByRole("option", { name: "Initiative" }));
    expect(await screen.findByText("Fresh lane")).toBeInTheDocument();
    release();
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText("Stale lane")).not.toBeInTheDocument();
    expect(screen.getByText("Fresh lane")).toBeInTheDocument();
  });

  it("says when there is nothing to plot, and shows a load error", async () => {
    mockApi.on("get", ADHOC, { ...DATA, lanes: [], ungrouped: [], milestones: undefined });
    const { unmount } = renderWithProviders(<TransformationRoadmap />);
    expect(await screen.findByText(/No cards with lifecycle dates to plot/)).toBeInTheDocument();
    unmount();

    mockApi.fail("get", ADHOC, 500, "boom");
    mockApi.fail("get", "/roadmaps", 500);
    renderWithProviders(<TransformationRoadmap />);
    expect(await screen.findByRole("alert")).toHaveTextContent(`GET ${ADHOC} failed`);
  });

  it("re-queries when the type or grouping changes, including no grouping", async () => {
    const { user } = renderWithProviders(<TransformationRoadmap />);
    await screen.findByText("Finance");
    fireEvent.mouseDown(screen.getByLabelText("Card type"));
    await user.click(await screen.findByRole("option", { name: "Initiative" }));
    await waitFor(() =>
      expect(mockApi.calls.some((c) =>
        c.path === "/roadmaps/data?type=Initiative&group_by=BusinessCapability")).toBe(true),
    );
    fireEvent.mouseDown(screen.getByLabelText("Group by"));
    await user.click(await screen.findByRole("option", { name: /— Ungrouped —/ }));
    await waitFor(() =>
      expect(mockApi.calls.some((c) => c.path === "/roadmaps/data?type=Initiative&group_by="))
        .toBe(true),
    );
    expect(screen.getByTestId("params")).toHaveTextContent("Group by=Ungrouped");
  });

  it("saves the current view under a name and loads it", async () => {
    mockApi.on("post", "/roadmaps", { id: "r9", name: "Mine", config: {} });
    const { user } = renderWithProviders(<TransformationRoadmap />);
    await screen.findByText("Finance");
    const menu = await openSavedMenu(user);
    await user.click(within(menu).getByText(/Save current view/));
    const dialog = await screen.findByRole("dialog");
    // A blank name saves nothing.
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(mockApi.calls.some((c) => c.method === "post")).toBe(false);
    await user.type(within(dialog).getByLabelText("Name"), "  Mine ");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "post",
        path: "/roadmaps",
        body: { name: "Mine", config: { type: "Application", group_by: "BusinessCapability" } },
      }),
    );
    await waitFor(() =>
      expect(mockApi.calls.some((c) => c.path === "/roadmaps/r9/data")).toBe(true),
    );
    // A loaded roadmap can take milestones.
    expect(await screen.findByRole("button", { name: /Add milestone/ })).toBeInTheDocument();
  });

  it("loads a saved roadmap with its scope, returns to a new view, and deletes one", async () => {
    const { user } = renderWithProviders(<TransformationRoadmap />);
    await screen.findByText("Finance");
    let menu = await openSavedMenu(user);
    await user.click(within(menu).getByText("Board view"));
    await waitFor(() =>
      expect(mockApi.calls.some((c) => c.path === "/roadmaps/r1/data")).toBe(true),
    );
    expect(screen.getByTestId("params")).toHaveTextContent("Card type=Initiative;Group by=Application");

    menu = await openSavedMenu(user);
    await user.click(within(menu).getByText("Bare"));
    await waitFor(() =>
      expect(mockApi.calls.some((c) => c.path === "/roadmaps/r2/data")).toBe(true),
    );
    // A roadmap without a saved scope keeps the current one.
    expect(screen.getByTestId("params")).toHaveTextContent("Card type=Initiative");

    menu = await openSavedMenu(user);
    const bare = within(menu).getByText("Bare").closest("li")!;
    await user.click(within(bare).getByRole("button"));
    await waitFor(() =>
      expect(mockApi.calls.some((c) => c.method === "delete" && c.path === "/roadmaps/r2"))
        .toBe(true),
    );
    // Deleting the open roadmap returns to the ad-hoc view.
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /Add milestone/ })).not.toBeInTheDocument(),
    );

    await user.keyboard("{Escape}");
    menu = await openSavedMenu(user);
    await user.click(within(menu).getByText("Board view"));
    menu = await openSavedMenu(user);
    const board = within(menu).getByText("Board view").closest("li")!;
    mockApi.calls.length = 0;
    await user.click(within(menu).getByText("New view"));
    await waitFor(() =>
      expect(mockApi.calls.some((c) => c.path.startsWith("/roadmaps/data?"))).toBe(true),
    );
    expect(board).toBeDefined();
  });

  it("adds a milestone to a loaded roadmap", async () => {
    mockApi.on("post", "/roadmaps/r1/milestones", {});
    const { user } = renderWithProviders(<TransformationRoadmap />);
    await screen.findByText("Finance");
    const menu = await openSavedMenu(user);
    await user.click(within(menu).getByText("Board view"));
    await user.click(await screen.findByRole("button", { name: /Add milestone/ }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Label"), "Cutover");
    // Without a date nothing is sent.
    await user.click(within(dialog).getByRole("button", { name: "Add" }));
    expect(mockApi.calls.some((c) => c.path.endsWith("/milestones"))).toBe(false);
    fireEvent.change(within(dialog).getByLabelText("Target date"), {
      target: { value: "2026-05-01" },
    });
    await user.click(within(dialog).getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "post",
        path: "/roadmaps/r1/milestones",
        body: { label: "Cutover", target_date: "2026-05-01" },
      }),
    );
  });

  it("cancels the dialogs", async () => {
    const { user } = renderWithProviders(<TransformationRoadmap />);
    await screen.findByText("Finance");
    const menu = await openSavedMenu(user);
    await user.click(within(menu).getByText(/Save current view/));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    const again = await openSavedMenu(user);
    await user.click(within(again).getByText("Board view"));
    await user.click(await screen.findByRole("button", { name: /Add milestone/ }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});
