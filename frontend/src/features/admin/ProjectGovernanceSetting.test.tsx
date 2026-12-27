import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", async () => (await import("@/test/apiMock")).apiClientModule());

import { setSemanticProfile } from "@/lib/semantics";
import { mockApi } from "@/test/apiMock";
import { renderWithProviders } from "@/test/render";
import ProjectGovernanceSetting from "./ProjectGovernanceSetting";

const PATH = "/settings/project-governance";
const OFF = {
  available: true,
  active: false,
  activation_history: [],
  effective_date: null,
  basis: null,
  effective_date_history: [],
  decision_roles: ["chair"],
};
const onSaved = vi.fn();
const open = () => renderWithProviders(<ProjectGovernanceSetting onSaved={onSaved} />);

beforeEach(() => {
  mockApi.reset();
  onSaved.mockClear();
  setSemanticProfile("govorg");
});
afterEach(() => setSemanticProfile("nora"));

describe("ProjectGovernanceSetting", () => {
  it("activates with a reason and leaves the effective date alone", async () => {
    mockApi.on("get", PATH, OFF);
    mockApi.on("patch", `${PATH}/activation`, {});
    const { user } = open();
    await user.click(await screen.findByRole("button", { name: "Activate" }));
    const dialog = await screen.findByRole("dialog");
    const confirm = within(dialog).getByRole("button", { name: "Activate" });
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByLabelText(/Reason/), "Decided in the steering group");
    await user.click(confirm);
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(mockApi.callsOf("patch").map((c) => [c.path, c.body])).toEqual([
      [`${PATH}/activation`, { active: true, reason: "Decided in the steering group" }],
    ]);
  });

  it("cannot be activated while no role may decide", async () => {
    mockApi.on("get", PATH, { ...OFF, decision_roles: [] });
    open();
    expect(await screen.findByText(/No role holds the authority to decide/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Activate" })).toBeDisabled();
  });

  it("can be switched off even when no role may decide any more", async () => {
    mockApi.on("get", PATH, { ...OFF, active: true, decision_roles: [] });
    open();
    expect(await screen.findByRole("button", { name: "Deactivate" })).toBeEnabled();
  });

  it("changes the date with its basis and reason, apart from the activation", async () => {
    mockApi.on("get", PATH, {
      ...OFF,
      effective_date: "2027-01-01",
      basis: "Circular 4",
      effective_date_history: [{ at: "2026-12-20T08:00:00Z", by: "Admin", reason: "First date", date: "2027-01-01", basis: "Circular 4" }],
    });
    mockApi.on("patch", `${PATH}/effective-date`, {});
    const { user } = open();
    const part = await screen.findByTestId("governance-effective-date");
    expect(part).toHaveTextContent("First date");
    await user.click(within(part).getByRole("button", { name: "Change date" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/Reason/), "Moved");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(mockApi.callsOf("patch").map((c) => [c.path, c.body])).toEqual([
      [`${PATH}/effective-date`, { effective_date: "2027-01-01", basis: "Circular 4", reason: "Moved" }],
    ]);
  });

  it("is not part of another metamodel", () => {
    setSemanticProfile("nora");
    open();
    expect(screen.queryByTestId("project-governance")).toBeNull();
    expect(mockApi.calls).toHaveLength(0);
  });
});
