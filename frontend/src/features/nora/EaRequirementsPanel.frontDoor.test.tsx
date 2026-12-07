/** Requirement front door fields and the journey entry (fix plan Part 12). */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/components/CardPicker", () => ({ default: () => null }));
vi.mock("@/components/UserMultiSelect", () => ({
  default: ({
    label,
    value,
    onChange,
  }: {
    label: string;
    value: { id: string; display_name: string }[];
    onChange: (v: { id: string; display_name: string }[]) => void;
  }) => (
    <div>
      <span>
        {label}: {value.map((u) => u.display_name).join(",")}
      </span>
      <button onClick={() => onChange([...value, { id: "u2", display_name: "Bea" }])}>
        pick Bea
      </button>
    </div>
  ),
}));
vi.mock("./RequirementJourneyDialog", () => ({
  default: ({ requirementId }: { requirementId: string | null }) =>
    requirementId ? <div data-testid="journey">journey:{requirementId}</div> : null,
}));

import { mockApi } from "@/test/apiMock";
import { renderWithProviders } from "@/test/render";
import EaRequirementsPanel from "./EaRequirementsPanel";

const ROW = {
  id: "r1",
  title: "Route payments",
  description: null,
  source: null,
  domain: "applications",
  status: "proposed",
  approved_by: null,
  approved_by_display_name: null,
  approved_at: null,
  initiative_id: null,
  initiative: null,
  cards: [],
  sponsor_id: "u1",
  sponsor_display_name: "Ada",
  expected_outcome: "One gateway",
  decision_route: "arb",
  created_at: "2026-12-01T00:00:00Z",
};

beforeEach(() => {
  mockApi.reset();
  mockApi.on("get", "/ea-requirements", [ROW]);
  mockApi.on("post", "/ea-requirements", ROW);
  mockApi.on("patch", "/ea-requirements/r1", ROW);
});

describe("EaRequirementsPanel front door", () => {
  it("captures sponsor, expected outcome and decision route on a new requirement", async () => {
    const { user } = renderWithProviders(<EaRequirementsPanel canManage />);
    await screen.findByText("Route payments");
    await user.click(screen.getByRole("button", { name: /Add requirement/ }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Requirement"), "New one");
    await user.type(within(dialog).getByLabelText("Expected outcome"), "Faster");
    await user.click(within(dialog).getByRole("button", { name: "pick Bea" }));
    await user.click(within(dialog).getByRole("combobox", { name: "Decision route" }));
    await user.click(await screen.findByRole("option", { name: "Architecture decision record" }));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mockApi.callsOf("post", "/ea-requirements")).toHaveLength(1));
    expect(mockApi.callsOf("post", "/ea-requirements")[0].body).toMatchObject({
      title: "New one",
      expected_outcome: "Faster",
      decision_route: "adr",
      sponsor_id: "u2",
    });
  });

  it("pre-fills the fields when editing and sends empty ones as null", async () => {
    const { user } = renderWithProviders(<EaRequirementsPanel canManage />);
    await screen.findByText("Route payments");
    await user.click(screen.getByRole("button", { name: "Edit requirement" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Sponsor: Ada")).toBeInTheDocument();
    const outcome = within(dialog).getByLabelText("Expected outcome");
    expect(outcome).toHaveValue("One gateway");
    await user.clear(outcome);
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mockApi.callsOf("patch", "/ea-requirements/r1")).toHaveLength(1));
    expect(mockApi.callsOf("patch", "/ea-requirements/r1")[0].body).toMatchObject({
      expected_outcome: null,
      decision_route: "arb",
      sponsor_id: "u1",
    });
  });

  it("opens the request journey", async () => {
    const { user } = renderWithProviders(<EaRequirementsPanel canManage={false} />);
    await screen.findByText("Route payments");
    await user.click(screen.getByRole("button", { name: "Request journey" }));
    expect(await screen.findByTestId("journey")).toHaveTextContent("journey:r1");
  });
});
