import { beforeEach, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ConceptualRolesAdmin from "./ConceptualRolesAdmin";
import { api } from "@/api/client";

const auth = vi.hoisted(() => ({ permissions: { "admin.metamodel": true } as Record<string, boolean> }));
vi.mock("@/hooks/AuthContext", () => ({ useAuthContext: () => ({ user: auth }) }));
vi.mock("@/hooks/useMetamodel", () => ({
  useMetamodel: () => ({ types: [{ key: "DataObject", label: "Data Object" }], relationTypes: [] }),
}));
vi.mock("@/hooks/useApiQuery", () => ({
  useApiQuery: () => ({
    data: auth.permissions["admin.metamodel"]
      ? {
          concept_types: ["DataObject"],
          domain_types: [],
          context_types: [],
          eligible_relation_types: [],
          configured: false,
        }
      : undefined,
  }),
}));
vi.mock("@/api/client", () => ({ api: { put: vi.fn() } }));
beforeEach(() => {
  auth.permissions = { "admin.metamodel": true };
  vi.mocked(api.put).mockReset();
});
it("saves only explicit selected roles, without enabling any extra relation", async () => {
  vi.mocked(api.put).mockResolvedValue({
    concept_types: ["DataObject"],
    domain_types: [],
    context_types: [],
    eligible_relation_types: [],
    configured: true,
  });
  render(<ConceptualRolesAdmin />);
  await userEvent.click(screen.getByRole("button", { name: "Apply" }));
  expect(api.put).toHaveBeenCalledWith("/data-models/roles", {
    concept_types: ["DataObject"],
    domain_types: [],
    context_types: [],
    eligible_relation_types: [],
  });
  expect(await screen.findByRole("alert")).toHaveTextContent("saved");
});
it("does not expose editing without metamodel administration", () => {
  auth.permissions = {};
  render(<ConceptualRolesAdmin />);
  expect(screen.queryByRole("button", { name: "Apply" })).not.toBeInTheDocument();
});
