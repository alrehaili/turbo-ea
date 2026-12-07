import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));

import { mockApi } from "@/test/apiMock";
import { renderWithProviders, userWith } from "@/test/render";
import type { MaturityAssessment, MaturityDimension, MaturityOverview } from "@/types";
import MaturityPage from "./MaturityPage";

const OVERVIEW: MaturityOverview = {
  latest: null,
  radar: [
    {
      dimension_key: "dga_capability",
      dimension_name: "EA Capability",
      level: 2,
      target_level: 4,
      max_level: 5,
    },
  ],
  trend: [{ id: "a1", title: "Q1", date: "2026-03-01", overall_score: 64, status: "approved" }],
  summary: { overall_score: 64, dimensions: 8, below_target: 3, assessments: 2, max_level: 5 },
};

const LIST: MaturityAssessment[] = [
  {
    id: "a1",
    title: "Q1 assessment",
    assessment_date: "2026-03-01",
    status: "approved",
    notes: null,
    overall_score: 64,
    created_by: null,
    approved_by: null,
    approved_by_display_name: null,
    approved_at: null,
  },
  {
    id: "a2",
    title: "Q2 draft",
    assessment_date: null,
    status: "draft",
    notes: null,
    overall_score: null,
    created_by: null,
    approved_by: null,
    approved_by_display_name: null,
    approved_at: null,
  },
];

function score(id: string, over: Record<string, unknown> = {}) {
  return {
    id,
    assessment_id: "a2",
    dimension_id: null,
    dimension_key: `custom_${id}`,
    dimension_name: `Dimension ${id}`,
    weight: 1,
    sort_order: 0,
    level: 1,
    target_level: 3,
    suggested_level: 0,
    evidence: null,
    notes: null,
    ...over,
  };
}

function draft(
  status: MaturityAssessment["status"] = "draft",
  complete = true,
): MaturityAssessment {
  return {
    ...LIST[1],
    status,
    coverage: {
      assessed: complete ? 2 : 1,
      total: 2,
      assessed_weight: complete ? 2 : 1,
      total_weight: 2,
      complete,
    },
    scores: [
      score("s1", {
        suggested_level: 3,
        evidence: [{ key: "apps_owned", kind: "ratio", value: 75, numerator: 3, denominator: 4 }],
      }),
      score("s2", { level: 3, target_level: 3 }),
    ],
  } as MaturityAssessment;
}

const DIMS: MaturityDimension[] = [
  {
    id: "d1",
    key: "dga_capability",
    name: "EA Capability",
    description: null,
    weight: 1,
    sort_order: 0,
    is_active: true,
    built_in: true,
  },
  {
    id: "d2",
    key: "custom_x",
    name: "Data Literacy",
    description: null,
    weight: 1,
    sort_order: 1,
    is_active: false,
    built_in: false,
  },
];

const MANAGER = userWith("maturity.view", "maturity.manage", "grc.manage");

beforeEach(() => {
  mockApi.reset();
  mockApi.on("get", "/maturity/overview", OVERVIEW);
  mockApi.on("get", "/maturity/assessments", LIST);
  mockApi.on("get", "/maturity/assessments/a2", () => draft());
  mockApi.on("post", "/maturity/assessments/a2/refresh-suggestions", () => draft());
  mockApi.on("patch", /^\/maturity\/assessments\/a2/, {});
  mockApi.on("post", /promote-opportunity$/, {});
  mockApi.on("get", "/maturity/dimensions?include_inactive=true", DIMS);
  mockApi.on("get", "/maturity/assessments/a2/history", { recorded: false, transitions: [] });
});

describe("MaturityPage", () => {
  it("shows the summary tiles, the accreditation reading and the assessment list", async () => {
    renderWithProviders(<MaturityPage />, { user: MANAGER });
    expect(await screen.findByText("EA Maturity Self-Assessment")).toBeInTheDocument();
    expect(screen.getByText("64%", { selector: "h6" })).toBeInTheDocument();
    // 64% of level 5 is level 3.2: DGA accreditation (level 3) is reached.
    // A self-assessment reading, never a claim that accreditation is granted.
    expect(screen.getByText(/Average level 3\.2/)).toHaveTextContent(
      "at or above DGA accreditation level 3 (self-assessment; accreditation is granted by DGA)",
    );
    expect(screen.getByText("8")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("Q1 assessment")).toBeInTheDocument();
    expect(screen.getByText("Q2 draft")).toBeInTheDocument();
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(2);
  });

  it("fits a narrow screen: the actions wrap and the list scrolls in its own box", async () => {
    renderWithProviders(<MaturityPage />, { user: MANAGER });
    const table = await screen.findByRole("table");
    expect(getComputedStyle(table.parentElement as HTMLElement).overflowX).toBe("auto");
    const actions = screen.getByRole("button", { name: /New assessment/ }).parentElement;
    expect(getComputedStyle(actions as HTMLElement).flexWrap).toBe("wrap");
    expect(getComputedStyle(actions?.parentElement as HTMLElement).flexWrap).toBe("wrap");
  });

  it("reads a partially scored latest assessment as partial, not as an accreditation level", async () => {
    mockApi.on("get", "/maturity/overview", {
      ...OVERVIEW,
      summary: {
        ...OVERVIEW.summary,
        coverage: { assessed: 3, total: 8, assessed_weight: 3, total_weight: 8, complete: false },
      },
    });
    renderWithProviders(<MaturityPage />, { user: MANAGER });
    expect(await screen.findByText("Partial: 3 of 8 dimensions assessed")).toBeInTheDocument();
    expect(screen.queryByText(/Average level/)).not.toBeInTheDocument();
  });

  it("says when nothing has been assessed yet and hides management from viewers", async () => {
    mockApi.on("get", "/maturity/overview", {
      ...OVERVIEW,
      radar: [],
      trend: [],
      summary: { overall_score: null, dimensions: 0, below_target: 0, assessments: 0, max_level: 5 },
    });
    mockApi.on("get", "/maturity/assessments", []);
    renderWithProviders(<MaturityPage />, { user: userWith("maturity.view") });
    expect(await screen.findByText("No assessment scored yet")).toBeInTheDocument();
    expect(screen.getByText("Submit an assessment to see the trend")).toBeInTheDocument();
    expect(screen.getByText("No assessments yet")).toBeInTheDocument();
    expect(screen.queryByText(/Average level/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /New assessment/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Manage dimensions/ })).not.toBeInTheDocument();
  });

  it("shows the load error", async () => {
    mockApi.fail("get", "/maturity/assessments", 500, "down");
    renderWithProviders(<MaturityPage />, { user: MANAGER });
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  it("creates an assessment with a trimmed title and opens it", async () => {
    mockApi.on("post", "/maturity/assessments", { ...LIST[1] });
    const { user } = renderWithProviders(<MaturityPage />, { user: MANAGER });
    await user.click(await screen.findByRole("button", { name: /New assessment/ }));
    const dialog = await screen.findByRole("dialog");
    // An empty title creates nothing.
    await user.click(within(dialog).getByRole("button", { name: "Create" }));
    expect(mockApi.calls.some((c) => c.method === "post" && c.path === "/maturity/assessments")).toBe(
      false,
    );
    await user.type(within(dialog).getByRole("textbox"), "  Q3 review  ");
    await user.click(within(dialog).getByRole("button", { name: "Create" }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "post",
        path: "/maturity/assessments",
        body: { title: "Q3 review" },
      }),
    );
    // The new assessment opens in the scoring dialog.
    expect(await screen.findByText("Dimension s1")).toBeInTheDocument();
  });

  it("offers no delete on an approved assessment", async () => {
    renderWithProviders(<MaturityPage />, { user: MANAGER });
    const row = (await screen.findByText("Q1 assessment")).closest("tr")!;
    expect(within(row).queryByRole("button", { name: "Delete" })).toBeNull();
  });

  it("deletes an assessment and reloads", async () => {
    mockApi.on("delete", "/maturity/assessments/a2", {});
    const { user } = renderWithProviders(<MaturityPage />, { user: MANAGER });
    const row = (await screen.findByText("Q2 draft")).closest("tr")!;
    const before = mockApi.calls.filter((c) => c.path === "/maturity/assessments").length;
    await user.click(within(row).getByRole("button"));
    await waitFor(() =>
      expect(mockApi.calls.filter((c) => c.path === "/maturity/assessments").length).toBe(
        before + 1,
      ),
    );
    expect(mockApi.calls.some((c) => c.method === "delete" && c.path === "/maturity/assessments/a2"))
      .toBe(true);
  });
});

describe("Assessment dialog", () => {
  async function openDraft(user = MANAGER) {
    const view = renderWithProviders(<MaturityPage />, { user });
    await view.user.click(await screen.findByText("Q2 draft"));
    await screen.findByText("Dimension s1");
    return view;
  }

  it("refreshes a draft's suggestions on open and shows the evidence", async () => {
    await openDraft();
    expect(mockApi.calls).toContainEqual({
      method: "post",
      path: "/maturity/assessments/a2/refresh-suggestions",
      body: {},
    });
    expect(screen.getByText("No automated evidence")).toBeInTheDocument();
    const s1 = screen.getByText("Dimension s1").closest("tr")!;
    expect(within(s1).getByText(/^3 · /)).toBeInTheDocument();
  });

  it("falls back to the stored draft when the refresh fails", async () => {
    mockApi.fail("post", "/maturity/assessments/a2/refresh-suggestions", 500);
    await openDraft();
    expect(screen.getByText("Dimension s2")).toBeInTheDocument();
  });

  it("does not refresh for a viewer and offers no actions", async () => {
    const view = renderWithProviders(<MaturityPage />, { user: userWith("maturity.view") });
    await view.user.click(await screen.findByText("Q2 draft"));
    await screen.findByText("Dimension s1");
    expect(mockApi.calls.some((c) => c.path.endsWith("refresh-suggestions"))).toBe(false);
    expect(screen.queryByRole("button", { name: "Submit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Create opportunity/ })).not.toBeInTheDocument();
  });

  it("accepts one suggestion, all suggestions, and refreshes on demand", async () => {
    const { user } = await openDraft();
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Accept suggestion" }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "patch",
        path: "/maturity/assessments/a2/scores/s1",
        body: { level: 3 },
      }),
    );
    mockApi.calls.length = 0;
    await user.click(within(dialog).getByRole("button", { name: /Accept all suggestions/ }));
    await waitFor(() =>
      expect(mockApi.calls.filter((c) => c.method === "patch")).toEqual([
        { method: "patch", path: "/maturity/assessments/a2/scores/s1", body: { level: 3 } },
      ]),
    );
    mockApi.calls.length = 0;
    await user.click(within(dialog).getByRole("button", { name: /Refresh suggestions/ }));
    await waitFor(() =>
      expect(mockApi.calls.some((c) => c.path.endsWith("refresh-suggestions"))).toBe(true),
    );
  });

  it("changes a level and a target", async () => {
    const { user } = await openDraft();
    const row = screen.getByText("Dimension s2").closest("tr")!;
    const [level, target] = within(row).getAllByRole("combobox");
    await user.click(level);
    await user.click(await screen.findByRole("option", { name: /^5 · / }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "patch",
        path: "/maturity/assessments/a2/scores/s2",
        body: { level: 5 },
      }),
    );
    await user.click(target);
    await user.click(await screen.findByRole("option", { name: "4" }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "patch",
        path: "/maturity/assessments/a2/scores/s2",
        body: { target_level: 4 },
      }),
    );
  });

  it("promotes a gap to an opportunity once", async () => {
    const { user } = await openDraft();
    const row = screen.getByText("Dimension s1").closest("tr")!;
    // Only the dimension below its target offers the promotion.
    const s2 = screen.getByText("Dimension s2").closest("tr")!;
    expect(within(s2).queryByRole("button", { name: /Create opportunity/ })).toBeNull();
    await user.click(within(row).getByRole("button", { name: /Create opportunity/ }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "post",
        path: "/maturity/assessments/a2/scores/s1/promote-opportunity",
        body: { domain: "BA", priority: "medium" },
      }),
    );
    expect(await within(row).findByRole("button", { name: /Created/ })).toBeDisabled();
  });

  it("submits a draft, then reopens or approves a submitted one", async () => {
    const { user } = await openDraft();
    await user.click(screen.getByRole("button", { name: "Submit" }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "patch",
        path: "/maturity/assessments/a2",
        body: { status: "submitted" },
      }),
    );

    mockApi.on("get", "/maturity/assessments/a2", () => draft("submitted"));
    await user.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await user.click(screen.getByText("Q2 draft"));
    await user.click(await screen.findByRole("button", { name: "Approve" }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "patch",
        path: "/maturity/assessments/a2",
        body: { status: "approved" },
      }),
    );
    await user.click(screen.getByRole("button", { name: "Reopen" }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "patch",
        path: "/maturity/assessments/a2",
        body: { status: "draft" },
      }),
    );
  });

  it("cannot approve until every dimension has a level", async () => {
    mockApi.on("get", "/maturity/assessments/a2", () => draft("submitted", false));
    await openDraft();
    expect(screen.getByText(/1 of 2 dimensions assessed/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Approve" })).toBeDisabled();
  });

  it("shows the API's refusal instead of failing silently", async () => {
    mockApi.on("get", "/maturity/assessments/a2", () => draft("submitted"));
    mockApi.fail("patch", "/maturity/assessments/a2", 403, {
      code: "self_approval",
      message: "The creator of an assessment cannot approve it",
    });
    const { user } = await openDraft();
    await user.click(screen.getByRole("button", { name: "Approve" }));
    expect(
      await screen.findByText("The creator of an assessment cannot approve it."),
    ).toBeInTheDocument();
  });

  it("re-opens an approved assessment only with a reason, and shows the history", async () => {
    mockApi.on("get", "/maturity/assessments/a2", () => draft("approved"));
    mockApi.on("get", "/maturity/assessments/a2/history", {
      recorded: true,
      transitions: [
        {
          from_status: "submitted",
          to_status: "approved",
          occurred_at: "2026-03-02T10:00:00Z",
          actor: { id: "u9", display_name: "Approver Nine" },
          reason: null,
        },
      ],
    });
    const { user } = await openDraft();
    expect(await screen.findByText(/Submitted → Approved by Approver Nine/)).toBeInTheDocument();
    expect(screen.getByText(/approved and locked/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Re-open" }));
    const reopen = await screen.findByRole("dialog", { name: "Re-open approved assessment" });
    const confirm = within(reopen).getByRole("button", { name: "Re-open" });
    expect(confirm).toBeDisabled();
    await user.type(within(reopen).getByLabelText("Reason"), "Evidence was revised");
    expect(confirm).toBeEnabled();
    await user.click(confirm);
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "patch",
        path: "/maturity/assessments/a2",
        body: { status: "draft", reason: "Evidence was revised" },
      }),
    );
  });

  it("locks the scores of a submitted assessment", async () => {
    mockApi.on("get", "/maturity/assessments/a2", () => draft("submitted"));
    await openDraft();
    const row = screen.getByText("Dimension s1").closest("tr")!;
    for (const box of within(row).getAllByRole("combobox")) {
      expect(box).toHaveAttribute("aria-disabled", "true");
    }
  });

  it("locks the scores of an approved assessment", async () => {
    mockApi.on("get", "/maturity/assessments/a2", () => draft("approved"));
    await openDraft();
    const row = screen.getByText("Dimension s1").closest("tr")!;
    for (const box of within(row).getAllByRole("combobox")) {
      expect(box).toHaveAttribute("aria-disabled", "true");
    }
    expect(within(row).queryByRole("button", { name: "Accept suggestion" })).toBeNull();
  });
});

describe("Dimensions dialog", () => {
  it("lists, adds, toggles and removes dimensions", async () => {
    mockApi.on("post", "/maturity/dimensions", {});
    mockApi.on("patch", /^\/maturity\/dimensions\//, {});
    mockApi.on("delete", /^\/maturity\/dimensions\//, {});
    const { user } = renderWithProviders(<MaturityPage />, { user: MANAGER });
    await user.click(await screen.findByRole("button", { name: /Manage dimensions/ }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("Data Literacy")).toBeInTheDocument();
    expect(within(dialog).getByText("Custom")).toBeInTheDocument();

    await user.click(within(dialog).getAllByRole("checkbox")[1]);
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "patch",
        path: "/maturity/dimensions/d2",
        body: { is_active: true },
      }),
    );

    // Only the custom dimension can be deleted.
    const custom = within(dialog).getByText("Data Literacy").closest("tr")!;
    const builtIn = within(dialog).getByText("EA Capability").closest("tr")!;
    expect(within(builtIn).queryAllByRole("button")).toHaveLength(0);
    await user.click(within(custom).getByRole("button"));
    await waitFor(() =>
      expect(mockApi.calls.some((c) => c.method === "delete" && c.path === "/maturity/dimensions/d2"))
        .toBe(true),
    );

    await user.click(within(dialog).getByRole("button", { name: "Add" }));
    expect(mockApi.calls.some((c) => c.method === "post" && c.path === "/maturity/dimensions")).toBe(
      false,
    );
    await user.type(within(dialog).getByLabelText("New dimension name"), " Data ");
    await user.click(within(dialog).getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "post",
        path: "/maturity/dimensions",
        body: { name: "Data" },
      }),
    );
  });
});
