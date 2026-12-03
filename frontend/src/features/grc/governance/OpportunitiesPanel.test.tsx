import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
// The picker is exercised by its own suite; here it only hands over a card.
vi.mock("@/components/CardPicker", () => ({
  default: ({
    label,
    onChange,
  }: {
    label: string;
    onChange: (v: { id: string; name: string; type: string } | null) => void;
  }) => (
    <div>
      <button onClick={() => onChange({ id: `${label}-1`, name: `${label} card`, type: "X" })}>
        pick {label}
      </button>
    </div>
  ),
}));

import { mockApi } from "@/test/apiMock";
import { renderWithProviders, userWith } from "@/test/render";
import OpportunitiesPanel from "./OpportunitiesPanel";

const ROWS = [
  {
    id: "o1",
    title: "Shared identity",
    description: "One login",
    domain: "AA",
    source: "manual",
    priority: "high",
    status: "proposed",
    initiative: null,
    cards: [],
    journey: { id: "j1", name: "Apply for permit" },
    journey_phase: "Submit",
    feasibility: "medium",
  },
  {
    id: "o2",
    title: "Data catalogue",
    description: null,
    domain: "DA",
    source: "manual",
    priority: "low",
    status: "realized",
    initiative: { id: "i1", name: "Data programme" },
    cards: [],
    journey: { id: "j2", name: "Renew licence" },
    journey_phase: null,
    feasibility: null,
  },
];

const REALIZED = {
  total_realized: 3,
  in_window: 3,
  series: [
    { label: "Q1 2026", year: 2026, quarter: 1, count: 0 },
    { label: "Q2 2026", year: 2026, quarter: 2, count: 3 },
  ],
};

const MANAGER = () => userWith("grc.manage", "ai.suggest");

beforeEach(() => {
  mockApi.reset();
  mockApi.on("get", "/improvement-opportunities", ROWS);
  mockApi.on("get", "/improvement-opportunities/realized-value", REALIZED);
  mockApi.on("post", "/improvement-opportunities", { id: "new" });
  mockApi.on("patch", /^\/improvement-opportunities\//, {});
  mockApi.on("delete", /^\/improvement-opportunities\//, {});
});

afterEach(() => vi.restoreAllMocks());

const dialogGone = () =>
  waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

describe("OpportunitiesPanel", () => {
  it("shows a read-only registry with the realized-value widget", async () => {
    renderWithProviders(<OpportunitiesPanel />, { user: userWith("grc.view") });
    expect(await screen.findByText("Shared identity")).toBeInTheDocument();
    expect(screen.getByText("Realized value")).toBeInTheDocument();
    expect(screen.getByText("3 realized in total")).toBeInTheDocument();
    expect(screen.getByTitle("Q2 2026: 3")).toBeInTheDocument();
    expect(screen.getByText("Feasibility: Medium")).toBeInTheDocument();
    expect(screen.getByText("Realized")).toBeInTheDocument();
    expect(screen.getByText("Data programme").closest("a")).toHaveAttribute("href", "/cards/i1");
    expect(screen.getByText("Apply for permit").closest("a")).toHaveAttribute(
      "href",
      "/cards/j1",
    );
    // Nothing to manage without grc.manage.
    expect(screen.queryByRole("button", { name: /New opportunity/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /AI suggest/ })).not.toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument();
  });

  it("says when there is nothing yet and hides an empty or failed widget", async () => {
    mockApi.on("get", "/improvement-opportunities", []);
    mockApi.on("get", "/improvement-opportunities/realized-value", {
      ...REALIZED,
      total_realized: 0,
    });
    const { unmount } = renderWithProviders(<OpportunitiesPanel />);
    expect(await screen.findByText(/No improvement opportunities yet/)).toBeInTheDocument();
    expect(screen.queryByText("Realized value")).not.toBeInTheDocument();
    unmount();

    mockApi.fail("get", "/improvement-opportunities", 500);
    mockApi.fail("get", "/improvement-opportunities/realized-value", 500);
    renderWithProviders(<OpportunitiesPanel />);
    expect(await screen.findByText(/No improvement opportunities yet/)).toBeInTheDocument();
    expect(screen.queryByText("Realized value")).not.toBeInTheDocument();
  });

  it("creates an opportunity with a journey, phase and feasibility", async () => {
    const { user } = renderWithProviders(<OpportunitiesPanel />, { user: MANAGER() });
    await user.click(await screen.findByRole("button", { name: /New opportunity/ }));
    const dialog = await screen.findByRole("dialog");
    // A blank title saves nothing.
    await user.click(within(dialog).getByRole("button", { name: "Create" }));
    expect(mockApi.calls.some((c) => c.method === "post")).toBe(false);

    await user.type(within(dialog).getByLabelText("Title"), "Single sign-on");
    await user.type(within(dialog).getByLabelText("Description"), "Why");
    fireEvent.mouseDown(within(dialog).getByLabelText("Domain"));
    await user.click(await screen.findByRole("option", { name: "SEC" }));
    fireEvent.mouseDown(within(dialog).getByLabelText("Priority"));
    await user.click(await screen.findByRole("option", { name: "High" }));
    fireEvent.mouseDown(within(dialog).getByLabelText("Feasibility"));
    await user.click(await screen.findByRole("option", { name: "Low" }));
    await user.click(within(dialog).getByRole("button", { name: "pick Beneficiary journey" }));
    await user.type(within(dialog).getByLabelText("Journey phase"), " Pay ");
    await user.click(within(dialog).getByRole("button", { name: "Create" }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "post",
        path: "/improvement-opportunities",
        body: {
          title: "Single sign-on",
          description: "Why",
          domain: "SEC",
          priority: "high",
          journey_card_id: "Beneficiary journey-1",
          journey_phase: "Pay",
          feasibility: "low",
        },
      }),
    );
    await dialogGone();
  });

  it("edits an existing opportunity and shows a save error", async () => {
    mockApi.fail("patch", "/improvement-opportunities/o2", 422, "Nope");
    const { user } = renderWithProviders(<OpportunitiesPanel />, { user: MANAGER() });
    const row = (await screen.findByText("Shared identity")).closest("tr")!;
    await user.click(within(row).getAllByRole("button", { name: /edit/ })[0]);
    let dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Edit opportunity")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Title")).toHaveValue("Shared identity");
    expect(within(dialog).getByLabelText("Journey phase")).toHaveValue("Submit");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "patch",
        path: "/improvement-opportunities/o1",
        body: {
          title: "Shared identity",
          description: "One login",
          domain: "AA",
          priority: "high",
          journey_card_id: "j1",
          journey_phase: "Submit",
          feasibility: "medium",
        },
      }),
    );
    await dialogGone();

    const other = screen.getByText("Data catalogue").closest("tr")!;
    await user.click(within(other).getAllByRole("button", { name: /edit/ })[0]);
    dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Description")).toHaveValue("");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText("PATCH /improvement-opportunities/o2 failed"))
      .toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await dialogGone();
  });

  it("changes status, assigns an initiative and deletes on confirmation", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValue(true);
    const { user } = renderWithProviders(<OpportunitiesPanel />, { user: MANAGER() });
    const row = (await screen.findByText("Shared identity")).closest("tr")!;

    fireEvent.mouseDown(within(row).getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: "Approved" }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "patch",
        path: "/improvement-opportunities/o1",
        body: { status: "approved" },
      }),
    );

    await user.click(within(row).getByRole("button", { name: "Assign initiative" }));
    let dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Save" })).toBeDisabled();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await dialogGone();
    await user.click(within(row).getByRole("button", { name: "Assign initiative" }));
    dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "pick Initiative" }));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "patch",
        path: "/improvement-opportunities/o1",
        body: { initiative_id: "Initiative-1" },
      }),
    );
    await dialogGone();

    const del = within(row).getByRole("button", { name: /delete/ });
    await user.click(del);
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Shared identity"));
    expect(mockApi.calls.some((c) => c.method === "delete")).toBe(false);
    await user.click(del);
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual(
        expect.objectContaining({ method: "delete", path: "/improvement-opportunities/o1" }),
      ),
    );
  });

  it("drafts opportunities with AI and adds the chosen ones", async () => {
    mockApi.on("post", "/improvement-opportunities/ai-suggest", {
      suggestions: [
        { title: "Retire fax", description: "Old", domain: "TA", priority: "low", source: "ai" },
        { title: "Open data", description: "New", domain: "DA", priority: "high", source: "ai" },
      ],
    });
    const { user } = renderWithProviders(<OpportunitiesPanel />, { user: MANAGER() });
    await user.click(await screen.findByRole("button", { name: /AI suggest/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Add 0 selected" })).toBeDisabled();
    fireEvent.mouseDown(within(dialog).getByLabelText("Language"));
    await user.click(await screen.findByRole("option", { name: "العربية" }));
    await user.type(within(dialog).getByLabelText("Focus (optional)"), "data");
    await user.click(within(dialog).getByRole("button", { name: "Generate" }));
    expect(await within(dialog).findByText("Retire fax")).toBeInTheDocument();
    expect(mockApi.calls).toContainEqual({
      method: "post",
      path: "/improvement-opportunities/ai-suggest",
      body: { locale: "ar", focus: "data" },
    });
    const boxes = within(dialog).getAllByRole("checkbox");
    await user.click(boxes[0]);
    await user.click(boxes[0]);
    await user.click(boxes[1]);
    await user.click(within(dialog).getByRole("button", { name: "Add 1 selected" }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "post",
        path: "/improvement-opportunities",
        body: { title: "Retire fax", description: "Old", domain: "TA", priority: "low",
          source: "ai" },
      }),
    );
    expect(mockApi.calls.some((c) => (c.body as { title?: string })?.title === "Open data"))
      .toBe(false);
    await dialogGone();
  });

  it("shows an AI error and can be cancelled", async () => {
    mockApi.fail("post", "/improvement-opportunities/ai-suggest", 503, "down");
    const { user } = renderWithProviders(<OpportunitiesPanel />, { user: MANAGER() });
    await user.click(await screen.findByRole("button", { name: /AI suggest/ }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Generate" }));
    expect(
      await within(dialog).findByText("POST /improvement-opportunities/ai-suggest failed"),
    ).toBeInTheDocument();
    expect(mockApi.calls).toContainEqual({
      method: "post",
      path: "/improvement-opportunities/ai-suggest",
      body: { locale: "en", focus: undefined },
    });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await dialogGone();
  });
});
