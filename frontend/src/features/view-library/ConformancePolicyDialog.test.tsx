/** Policy versions: a version is never edited; drafts are activated (fix plan Part 08). */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));

import { mockApi } from "@/test/apiMock";
import { renderWithProviders } from "@/test/render";
import ConformancePolicyDialog from "./ConformancePolicyDialog";

const RULES = [{ id: "own", card_type: "Application", kind: "owner" }];
const POLICIES = [
  { id: "p2", version: 2, name: "Next", status: "draft", effective_from: null, rules: RULES },
  { id: "p1", version: 1, name: "Baseline", status: "active", effective_from: null, rules: RULES },
];

beforeEach(() => {
  mockApi.reset();
  mockApi.on("get", "/conformance/policies", POLICIES);
  mockApi.on("post", "/conformance/policies/p2/activate", { ...POLICIES[0], status: "active" });
  mockApi.on("post", "/conformance/policies", { ...POLICIES[0], id: "p3", version: 3 });
});

function setup() {
  const onChanged = vi.fn();
  const r = renderWithProviders(
    <ConformancePolicyDialog open onClose={() => {}} onChanged={onChanged} />,
  );
  return { ...r, onChanged };
}

describe("ConformancePolicyDialog", () => {
  it("lists versions and activates a draft only", async () => {
    const { user, onChanged } = setup();
    expect(await screen.findByText("v2 · Next · 1 rule")).toBeInTheDocument();
    expect(screen.getByText("v1 · Baseline · 1 rule")).toBeInTheDocument();
    const activate = screen.getAllByRole("button", { name: "Activate" });
    expect(activate).toHaveLength(1);
    await user.click(activate[0]);
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(mockApi.callsOf("post", "/conformance/policies/p2/activate")).toHaveLength(1);
  });

  it("starts a new version from the active rules and saves it as a draft", async () => {
    const { user } = setup();
    await user.click(await screen.findByRole("button", { name: "New version from the active one" }));
    const rules = screen.getByLabelText("Rules (JSON)") as HTMLTextAreaElement;
    expect(JSON.parse(rules.value)).toEqual(RULES);
    const save = screen.getByRole("button", { name: "Save draft" });
    expect(save).toBeDisabled();
    await user.type(screen.getByLabelText("Version name"), "  v3 ");
    await user.click(save);
    await waitFor(() =>
      expect(mockApi.callsOf("post", "/conformance/policies")[0]?.body).toEqual({
        name: "v3",
        rules: RULES,
      }),
    );
  });

  it("refuses rules that are not JSON", async () => {
    const { user } = setup();
    await user.click(await screen.findByRole("button", { name: "New version from the active one" }));
    fireEvent.change(screen.getByLabelText("Rules (JSON)"), { target: { value: "{oops" } });
    await user.type(screen.getByLabelText("Version name"), "Bad");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByText("The rules are not valid JSON.")).toBeInTheDocument();
    expect(mockApi.callsOf("post", "/conformance/policies")).toHaveLength(0);
  });
});
