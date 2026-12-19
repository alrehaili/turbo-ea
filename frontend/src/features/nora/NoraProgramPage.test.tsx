import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
// The three registers below the tracker have their own suites.
vi.mock("@/features/nora/EaRequirementsPanel", () => ({ default: () => null }));
vi.mock("@/features/nora/NeaEvidencePanel", () => ({ default: () => null }));
vi.mock("@/features/nora/PlateausSegmentsPanel", () => ({ default: () => null }));
vi.mock("@/features/nora/EvidencePickerDialog", () => ({
  default: ({
    open,
    onClose,
    onAdd,
  }: {
    open: boolean;
    onClose: () => void;
    onAdd: (v: { kind: string; ref: string; label: string | null }) => void;
  }) =>
    open ? (
      <div>
        <button onClick={() => onAdd({ kind: "link", ref: "https://x.test", label: "Spec" })}>
          add spec
        </button>
        <button onClick={onClose}>close picker</button>
      </div>
    ) : null,
}));

import { mockApi } from "@/test/apiMock";
import { renderWithProviders, userWith } from "@/test/render";
import NoraProgramPage from "./NoraProgramPage";

function deliverable(over: Record<string, unknown>) {
  return {
    id: "d1",
    stage_no: 1,
    key: "s1_strategy",
    domain: null,
    title: "Strategy document",
    description: "Why we do EA",
    status: "inProgress",
    built_in: true,
    evidence: [],
    owner_display_name: null,
    approved_by_display_name: null,
    approved_at: null,
    ...over,
  };
}

const V1 = {
  methodology: "v1",
  stages: [
    {
      stage_no: 1,
      progress: 50,
      complete: false,
      deliverables: [
        deliverable({
          evidence: [
            { kind: "link", ref: "/cards/c1", label: null },
            { kind: "link", ref: "https://example.org/doc", label: "Doc" },
          ],
        }),
        deliverable({ id: "d2", key: "s1_custom", title: "Custom item", built_in: false,
          status: "approved", approved_at: "2026-01-02T10:00:00Z",
          approved_by_display_name: "Dana" }),
      ],
    },
    { stage_no: 0, progress: 100, complete: true,
      deliverables: [deliverable({ id: "d3", stage_no: 0, key: "gov", title: "Board",
        status: "descoped", domain: "BA", description: null })] },
    { stage_no: 2, progress: 0, complete: false, deliverables: [] },
  ],
  practice: {
    stage_no: -1,
    progress: 0,
    complete: false,
    deliverables: [
      deliverable({ id: "p1", stage_no: -1, key: "practice_mandates", title: "Mandates" }),
      deliverable({ id: "p2", stage_no: -1, key: "practice_unknown", title: "Other" }),
    ],
  },
  summary: { total: 5, approved: 1, progress: 20 },
};

const V2 = {
  methodology: "v2",
  stages: [
    {
      stage_no: 2,
      progress: 0,
      complete: false,
      deliverables: [
        deliverable({ id: "v1", key: "p2_ba_data_collection", title: "Collect BA data" }),
        deliverable({ id: "v2", key: "p5_gaps", title: "Gap list" }),
        deliverable({ id: "v3", key: "p6_roadmap", title: "Roadmap" }),
        deliverable({ id: "v4", key: "p3_other", title: "Other v2" }),
      ],
    },
  ],
  practice: null,
  summary: { total: 4, approved: 4, progress: 100 },
};

const DASH = {
  approvals: { total: 10, approved: 6, in_review: 2, draft: 1, broken: 1, rejected: 0,
    approved_pct: 60 },
  landscape: { current: 40, transition: 3, target: 5 },
  gaps: { create: 1, replace: 2, modify: 3, retire: 4, total: 10, untraceable: 2 },
  initiatives: { onTrack: 4, atRisk: 2, offTrack: 1, noReport: 3 },
  waivers: { active: 5, pending: 1, expiringSoon: 2, expired: 1 },
  opportunities: { proposed: 3, approved: 2, inTransition: 1, realized: 7 },
  compliance: { open: 4, critical: 1, high: 2 },
  strategy: { pillars: 3, objectives: 9, unpillared: 2 },
};

function routes() {
  return [
    { path: "/nora" },
    { path: "*", element: <LocationProbe /> },
  ];
}

function LocationProbe() {
  return <div data-testid="moved">{window.location.pathname}</div>;
}

function render(user = userWith("nora.manage", "admin.settings")) {
  return renderWithProviders(<NoraProgramPage />, { route: "/nora", routes: routes(), user });
}

beforeEach(() => {
  mockApi.reset();
  mockApi.on("get", "/nora-program", V1);
  mockApi.on("get", "/nora-program/dashboard", DASH);
  mockApi.on("patch", /^\/nora-program\/deliverables\//, {});
  mockApi.on("post", "/nora-program/deliverables", {});
  mockApi.on("delete", /^\/nora-program\/deliverables\//, {});
  mockApi.on("post", "/nora-program/methodology", {});
});

async function openStage(name: RegExp | string) {
  fireEvent.click(await screen.findByText(name));
}

describe("NoraProgramPage", () => {
  it("shows the summary and every dashboard tile", async () => {
    render();
    expect(await screen.findByText("NORA EA Program")).toBeInTheDocument();
    expect(screen.getByText("1/5 · 20%")).toBeInTheDocument();
    expect(screen.getByText("10-stage methodology")).toBeInTheDocument();
    expect(await screen.findByText("60%")).toBeInTheDocument();
    expect(screen.getByText(/1 broken/)).toBeInTheDocument();
    expect(screen.getByText(/\+8/)).toBeInTheDocument();
    expect(screen.getByText(/2 untraceable/)).toBeInTheDocument();
    expect(screen.getByText(/3 no report/)).toBeInTheDocument();
    expect(screen.getByText(/2 expiring soon/)).toBeInTheDocument();
    expect(screen.getByText(/1 expired/)).toBeInTheDocument();
    expect(screen.getByText(/7 realized/)).toBeInTheDocument();
    expect(screen.getByText(/1 critical/)).toBeInTheDocument();
    expect(screen.getByText(/2 high/)).toBeInTheDocument();
    expect(screen.getByText(/2 not aligned to a pillar/)).toBeInTheDocument();
    // Assessment F08: the counted population is named, against the evidence pack.
    expect(screen.getByTestId("nora-population-note")).toHaveTextContent("hidden card types included");
    expect(screen.queryByText(/Enrichment data unavailable/)).not.toBeInTheDocument();
    // An empty stage is not listed.
    expect(screen.queryByText(/Stage 2/)).not.toBeInTheDocument();
    expect(screen.getByText("Continuous Governance")).toBeInTheDocument();
    expect(screen.getByText("Practice establishment (operating model)")).toBeInTheDocument();
  });

  it("keeps a usable dashboard when its aggregation fails", async () => {
    mockApi.fail("get", "/nora-program/dashboard", 500);
    mockApi.on("get", "/nora-program", V2);
    render(userWith("nora.view"));
    expect(await screen.findByText(/Enrichment data unavailable/)).toBeInTheDocument();
    expect(screen.getByText("No open findings")).toBeInTheDocument();
    expect(screen.getByText("Updated 7-phase methodology")).toBeInTheDocument();
    expect(screen.getByText("4/4 · 100%")).toBeInTheDocument();
    // Only admins may switch, only managers may author.
    expect(screen.queryByRole("button", { name: /Switch to updated/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /New NORA document/ })).not.toBeInTheDocument();
  });

  it("keeps its spinner when the program cannot load", async () => {
    mockApi.fail("get", "/nora-program", 500, "down");
    render();
    // The page keeps its spinner; the error has nowhere to render until data arrives.
    await waitFor(() =>
      expect(mockApi.calls.some((c) => c.path === "/nora-program")).toBe(true),
    );
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });

  it("opens each tile's destination", async () => {
    const labels = [
      "Card Approvals",
      "Landscape",
      "Gaps & Changes",
      "Initiative Health",
      "Standard Waivers",
      "Opportunities",
      "Open Findings",
      "Strategic Pillars",
    ];
    for (const label of labels) {
      const { user, unmount } = render();
      await user.click(await screen.findByText(label));
      expect(screen.getByTestId("moved")).toBeInTheDocument();
      unmount();
    }
  });

  it("lists deliverables with evidence, approval and suggestions", async () => {
    const { user } = render(userWith("nora.view"));
    await openStage(/Stage 1/);
    expect(await screen.findByText("Strategy document")).toBeInTheDocument();
    expect(screen.getByText("/cards/c1").closest("a")).not.toHaveAttribute("target");
    expect(screen.getByText("Doc").closest("a")).toHaveAttribute("target", "_blank");
    expect(screen.getAllByText("In progress").length).toBeGreaterThan(0);
    expect(screen.getByText("Approved")).toBeInTheDocument();
    // Read-only: no delete, no evidence add, no add deliverable.
    expect(screen.queryByRole("button", { name: /Add deliverable/ })).not.toBeInTheDocument();

    await openStage("Continuous Governance");
    expect(await screen.findByText("Board")).toBeInTheDocument();
    expect(screen.getByText("Descoped")).toBeInTheDocument();

    await openStage("Practice establishment (operating model)");
    const chip = await screen.findByText("Create document");
    await user.click(chip);
    expect(screen.getByTestId("moved")).toBeInTheDocument();
  });

  it("offers v2 deep links per deliverable", async () => {
    mockApi.on("get", "/nora-program", V2);
    const { user, unmount } = render();
    await openStage(/Phase 2/);
    expect(await screen.findByText("Import DGA templates")).toBeInTheDocument();
    expect(screen.getByText("Open Gap Analysis")).toBeInTheDocument();
    expect(screen.getByText("Open Roadmap")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Switch to updated/ })).not.toBeInTheDocument();
    await user.click(screen.getByText("Open Roadmap"));
    expect(screen.getByTestId("moved")).toBeInTheDocument();
    unmount();
  });

  it("changes status, adds and removes evidence, and shows a patch error", async () => {
    const { user } = render();
    await openStage(/Stage 1/);
    const row = (await screen.findByText("Strategy document")).closest("tr")!;

    fireEvent.mouseDown(within(row).getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: "In review" }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "patch",
        path: "/nora-program/deliverables/d1",
        body: { status: "inReview" },
      }),
    );

    await user.click(within(row).getByRole("button", { name: "Add evidence link" }));
    await user.click(screen.getByRole("button", { name: "close picker" }));
    expect(screen.queryByRole("button", { name: "add spec" })).not.toBeInTheDocument();
    await user.click(within(row).getByRole("button", { name: "Add evidence link" }));
    await user.click(screen.getByRole("button", { name: "add spec" }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "patch",
        path: "/nora-program/deliverables/d1",
        body: {
          evidence: [
            { kind: "link", ref: "/cards/c1", label: null },
            { kind: "link", ref: "https://example.org/doc", label: "Doc" },
            { kind: "link", ref: "https://x.test", label: "Spec" },
          ],
        },
      }),
    );

    const docChip = within(row).getByText("Doc").closest(".MuiChip-root")!;
    fireEvent.click(docChip.querySelector(".MuiChip-deleteIcon")!);
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "patch",
        path: "/nora-program/deliverables/d1",
        body: { evidence: [{ kind: "link", ref: "/cards/c1", label: null }] },
      }),
    );

    mockApi.fail("patch", "/nora-program/deliverables/d1", 409, "Locked");
    fireEvent.mouseDown(within(row).getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: "Approved" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Locked");
    await user.click(within(alert).getByRole("button"));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  it("adds and deletes a custom deliverable", async () => {
    const { user } = render();
    await openStage(/Stage 1/);
    const custom = (await screen.findByText("Custom item")).closest("tr")!;
    // Built-in deliverables cannot be deleted.
    const builtIn = screen.getByText("Strategy document").closest("tr")!;
    expect(within(builtIn).queryByRole("button", { name: /delete/ })).not.toBeInTheDocument();
    await user.click(within(custom).getByRole("button", { name: /delete/ }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual(
        expect.objectContaining({ method: "delete", path: "/nora-program/deliverables/d2" }),
      ),
    );

    const stage = custom.closest(".MuiAccordion-root") as HTMLElement;
    await user.click(within(stage).getByRole("button", { name: /Add deliverable/ }));
    let dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Create" })).toBeDisabled();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await user.click(within(stage).getByRole("button", { name: /Add deliverable/ }));
    dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Deliverable"), "  Extra  ");
    await user.click(within(dialog).getByRole("button", { name: "Create" }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "post",
        path: "/nora-program/deliverables",
        body: { stage_no: 1, title: "Extra" },
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("starts a NORA document from the menu", async () => {
    const { user } = render();
    await user.click(await screen.findByRole("button", { name: /New NORA document/ }));
    await user.click(await screen.findByRole("menuitem", { name: "EA Project Plan" }));
    expect(screen.getByTestId("moved")).toBeInTheDocument();
  });

  it("starts a practice document from the menu", async () => {
    const { user } = render();
    await user.click(await screen.findByRole("button", { name: /New NORA document/ }));
    await user.click(await screen.findByRole("menuitem", { name: "EA Mandates" }));
    expect(screen.getByTestId("moved")).toBeInTheDocument();
  });

  it("switches to the updated methodology, and reports a refusal", async () => {
    const { user } = render();
    await user.click(await screen.findByRole("button", { name: /Switch to updated/ }));
    let dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    mockApi.fail("post", "/nora-program/methodology", 409, "Already switched");
    await user.click(screen.getByRole("button", { name: /Switch to updated/ }));
    dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Switch methodology" }));
    expect(await screen.findByText("Already switched"))
      .toBeInTheDocument();

    mockApi.on("post", "/nora-program/methodology", {});
    mockApi.on("get", "/nora-program", V2);
    await user.click(within(dialog).getByRole("button", { name: "Switch methodology" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await screen.findByText("Updated 7-phase methodology")).toBeInTheDocument();
  });
});
