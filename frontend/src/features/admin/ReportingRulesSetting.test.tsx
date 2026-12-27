import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", async () => (await import("@/test/apiMock")).apiClientModule());

import { setSemanticProfile } from "@/lib/semantics";
import { mockApi } from "@/test/apiMock";
import { renderWithProviders } from "@/test/render";
import ReportingRulesSetting from "./ReportingRulesSetting";

const PATH = "/settings/govorg-reporting-rules";
const UNRATIFIED = {
  candidate_max_level: 1,
  candidate_ratified: false,
  gate_ratified: false,
  gap_min_importance: null,
  exception_min_risk: null,
};

beforeEach(() => {
  mockApi.reset();
  setSemanticProfile("govorg");
});
afterEach(() => setSemanticProfile("nora"));

describe("ReportingRulesSetting", () => {
  it("starts with nothing approved and saves what is chosen", async () => {
    let stored: object = UNRATIFIED;
    mockApi.on("get", PATH, () => stored);
    mockApi.on("patch", PATH, (_: string, body: unknown) => (stored = body as object));
    const onSaved = vi.fn();
    renderWithProviders(<ReportingRulesSetting onSaved={onSaved} onError={vi.fn()} />);
    const user = userEvent.setup();
    const gate = await screen.findByLabelText(/mandatory review is approved/);
    expect(gate).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();

    await user.click(gate);
    await user.click(screen.getByLabelText(/overdue exception is significant/));
    await user.click(await screen.findByRole("option", { name: "High" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(mockApi.callsOf("patch", PATH)[0].body).toEqual({
      ...UNRATIFIED,
      gate_ratified: true,
      exception_min_risk: "high",
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeDisabled());
  });

  it("clears a threshold back to not approved, and reports a refusal", async () => {
    mockApi.on("get", PATH, { ...UNRATIFIED, gap_min_importance: "high" });
    mockApi.fail("patch", PATH, 500, "boom");
    const onError = vi.fn();
    renderWithProviders(<ReportingRulesSetting onSaved={vi.fn()} onError={onError} />);
    const user = userEvent.setup();
    await user.click(await screen.findByLabelText(/gap is significant/));
    await user.click(await screen.findByRole("option", { name: "Not approved yet" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onError).toHaveBeenCalled());
    expect(mockApi.callsOf("patch", PATH)[0].body).toEqual(UNRATIFIED);
  });

  it("is not part of another metamodel", () => {
    setSemanticProfile("nora");
    renderWithProviders(<ReportingRulesSetting onSaved={vi.fn()} onError={vi.fn()} />);
    expect(screen.queryByTestId("reporting-rules")).toBeNull();
    expect(mockApi.calls).toHaveLength(0);
  });
});
