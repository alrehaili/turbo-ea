/**
 * ARB approval records an implementation disposition (fix plan Part 06), and
 * the risk headings say which risks they count.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/features/decision-implementation/DecisionImplementationPanel", () => ({
  default: () => <div />,
}));
vi.mock("@/features/grc/risk/LinkedRisksList", () => ({ default: () => <div /> }));

import { ApiError } from "@/api/client";
import { mockApi } from "@/test/apiMock";
import { renderWithProviders } from "@/test/render";
import ArchitectureReviewBoard from "./ArchitectureReviewBoard";

const REVIEW = {
  id: "r1",
  title: "Billing platform",
  subject: { id: "c1", name: "Billing", type: "Application" },
  summary: null,
  status: "scheduled",
  decision_notes: null,
  decided_at: null,
};

function detail(riskCount: number | null) {
  return {
    ...REVIEW,
    context: {
      impact: { total_affected: 4, critical_count: 1, risk_count: riskCount },
      risks: [{ id: "k1", reference: "R-1", title: "Outage", level: "high", status: "open" }],
      adrs: [],
      exceptions: [],
    },
  };
}

async function openApprove(riskCount: number | null = 2) {
  mockApi.on("get", "/arb", [REVIEW]);
  mockApi.on("get", "/arb/r1", detail(riskCount));
  mockApi.on("get", "/decisions/implementation-queue", { items: [] });
  renderWithProviders(<ArchitectureReviewBoard />);
  fireEvent.click(await screen.findByText("Billing platform"));
  fireEvent.click(await screen.findByRole("button", { name: "Approve" }));
  return screen.findByRole("dialog", { name: "Approve review" });
}

describe("ArchitectureReviewBoard approval", () => {
  beforeEach(() => mockApi.reset());

  it("names the scope of each risk count", async () => {
    mockApi.on("get", "/arb", [REVIEW]);
    mockApi.on("get", "/arb/r1", detail(2));
    mockApi.on("get", "/decisions/implementation-queue", { items: [] });
    renderWithProviders(<ArchitectureReviewBoard />);
    fireEvent.click(await screen.findByText("Billing platform"));
    expect(await screen.findByText("Risks on connected cards: 2")).toBeInTheDocument();
    expect(screen.getByText("Risks on the subject card (1)")).toBeInTheDocument();
  });

  it("hides the connected-card risk count when risks are withheld", async () => {
    mockApi.on("get", "/arb", [REVIEW]);
    mockApi.on("get", "/arb/r1", detail(null));
    mockApi.on("get", "/decisions/implementation-queue", { items: [] });
    renderWithProviders(<ArchitectureReviewBoard />);
    fireEvent.click(await screen.findByText("Billing platform"));
    await screen.findByText("Risks on the subject card (1)");
    expect(screen.queryByText(/Risks on connected cards/)).not.toBeInTheDocument();
  });

  it("approves with 'no implementation needed' and its reason", async () => {
    mockApi.on("patch", "/arb/r1", { ...REVIEW, status: "approved" });
    const dialog = await openApprove();
    fireEvent.click(within(dialog).getByLabelText("No implementation needed"));
    const confirm = within(dialog).getByRole("button", { name: "Approve" });
    expect(confirm).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Why no implementation is needed"), {
      target: { value: "Policy clarification only." },
    });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(mockApi.callsOf("patch", "/arb/r1")[0]?.body).toEqual({
        status: "approved",
        implementation_disposition: "not_required",
        implementation_rationale: "Policy clarification only.",
      }),
    );
  });

  it("approves with a deadline by default", async () => {
    mockApi.on("patch", "/arb/r1", { ...REVIEW, status: "approved" });
    const dialog = await openApprove();
    expect(within(dialog).getByText(/joins the implementation queue/)).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("Implementation deadline"), {
      target: { value: "2027-01-31" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Approve" }));
    await waitFor(() =>
      expect(mockApi.callsOf("patch", "/arb/r1")[0]?.body).toEqual({
        status: "approved",
        implementation_due_date: "2027-01-31",
      }),
    );
  });

  it("keeps the dialog open and explains a refusal", async () => {
    mockApi.on("patch", "/arb/r1", () => {
      throw new ApiError("no", 403, { code: "self_approval", message: "no" });
    });
    const dialog = await openApprove();
    fireEvent.click(within(dialog).getByRole("button", { name: "Approve" }));
    expect(
      await within(dialog).findByText("The person who raised a review cannot decide it."),
    ).toBeInTheDocument();
  });
});
