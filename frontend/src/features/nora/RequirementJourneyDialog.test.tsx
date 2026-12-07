/** One request followed end to end (fix plan Part 12). */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));

import { mockApi } from "@/test/apiMock";
import { renderWithProviders } from "@/test/render";
import RequirementJourneyDialog from "./RequirementJourneyDialog";

const URL = "/ea-requirements/r1/journey";
const FULL = {
  requirement: {
    title: "Route payments",
    status: "approved",
    decision_route: "arb",
    expected_outcome: "One gateway",
    sponsor_display_name: "Ada",
  },
  decisions: [
    { kind: "arb", id: "d1", reference: null, title: "Hub review", status: "approved",
      implementation: { disposition: "required", status: "in_progress" } },
  ],
  withheld_decisions: 0,
  initiative: { id: "i1", name: "Cycle 2027" },
  initiative_withheld: false,
  milestones: [{ id: "m1", label: "Go live", target_date: "2027-03-01" }],
  benefits: [{ id: "b1", title: "Fewer gateways", status: "planned",
    via: ["decision", "initiative"] }],
  next_action: "track_delivery",
};

beforeEach(() => mockApi.reset());

describe("RequirementJourneyDialog", () => {
  it("follows the request through decision, initiative, milestones and benefits", async () => {
    mockApi.on("get", URL, FULL);
    renderWithProviders(<RequirementJourneyDialog requirementId="r1" canManage onClose={() => {}} />);
    expect(
      await screen.findByText("Next: track delivery and benefit realisation."),
    ).toBeInTheDocument();
    expect(screen.getByText(/Sponsor: Ada/)).toHaveTextContent("Architecture Review Board");
    expect(screen.getByText("One gateway")).toBeInTheDocument();
    expect(screen.getByText(/Hub review · approved · Implementation: in_progress/)).toBeInTheDocument();
    expect(screen.getByText("Cycle 2027")).toBeInTheDocument();
    expect(screen.getByText("2027-03-01 · Go live")).toBeInTheDocument();
    expect(
      screen.getByText(/Fewer gateways · planned · through the decision, through the initiative/),
    ).toBeInTheDocument();
    // A decision exists, so no review is offered.
    expect(screen.queryByRole("button", { name: /Raise an ARB review/ })).not.toBeInTheDocument();
  });

  it("says a section is withheld rather than empty", async () => {
    mockApi.on("get", URL, {
      ...FULL,
      decisions: [],
      withheld_decisions: 2,
      initiative: null,
      initiative_withheld: true,
      milestones: null,
      benefits: null,
      next_action: "await_decision",
    });
    renderWithProviders(
      <RequirementJourneyDialog requirementId="r1" canManage={false} onClose={() => {}} />,
    );
    expect(
      await screen.findByText(/2 linked decisions are not shown/),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/Not shown/)).toHaveLength(3);
    expect(screen.queryByText("None yet")).not.toBeInTheDocument();
  });

  it("raises an ARB review when a manager asks and reloads", async () => {
    mockApi.on("get", URL, { ...FULL, decisions: [], next_action: "raise_decision" });
    mockApi.on("post", "/ea-requirements/r1/raise-review", { arb_review_id: "new" });
    const { user } = renderWithProviders(
      <RequirementJourneyDialog requirementId="r1" canManage onClose={() => {}} />,
    );
    await user.click(await screen.findByRole("button", { name: /Raise an ARB review/ }));
    await waitFor(() =>
      expect(mockApi.callsOf("post", "/ea-requirements/r1/raise-review")).toHaveLength(1),
    );
    await waitFor(() => expect(mockApi.callsOf("get", URL).length).toBeGreaterThan(1));
  });

  it("shows a failed raise", async () => {
    mockApi.on("get", URL, { ...FULL, decisions: [] });
    mockApi.fail("post", "/ea-requirements/r1/raise-review", 403, "Forbidden");
    const { user } = renderWithProviders(
      <RequirementJourneyDialog requirementId="r1" canManage onClose={() => {}} />,
    );
    await user.click(await screen.findByRole("button", { name: /Raise an ARB review/ }));
    expect(
      await screen.findByText("POST /ea-requirements/r1/raise-review failed"),
    ).toBeInTheDocument();
  });

  it("reports a journey that cannot load", async () => {
    mockApi.fail("get", URL, 500);
    renderWithProviders(<RequirementJourneyDialog requirementId="r1" canManage onClose={() => {}} />);
    expect(await screen.findByText("The journey could not be loaded.")).toBeInTheDocument();
  });
});
