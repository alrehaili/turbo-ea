import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";

const navigate = vi.fn();
vi.mock("react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-router")>()),
  useNavigate: () => navigate,
}));
const auth = vi.hoisted(() => ({ permissions: {} as Record<string, boolean> }));
vi.mock("@/hooks/AuthContext", () => ({
  useAuthContext: () => ({ user: { id: "u1", permissions: auth.permissions } }),
}));
vi.mock("@/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/client")>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn() } };
});

import { api } from "@/api/client";
import DataModelsPage from "./DataModelsPage";

const MODELS = [
  { id: "m1", name: "Customer orders", kind: "logical", status: "draft", description: null, revision: 4, updated_at: null },
  { id: "m2", name: "الخدمات الحكومية", kind: "conceptual", status: "published", description: null, revision: 1, updated_at: null },
];

function renderPage() {
  return render(
    <MemoryRouter>
      <DataModelsPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  navigate.mockReset();
  auth.permissions = { "data_models.view": true, "data_models.edit": true };
  vi.mocked(api.get).mockReset().mockResolvedValue(MODELS);
  vi.mocked(api.post).mockReset();
});

describe("DataModelsPage", () => {
  it("lists the models with kind, status and revision, and opens one", async () => {
    renderPage();
    expect(await screen.findByText("Customer orders")).toBeInTheDocument();
    expect(screen.getByText("Logical · Draft · Revision 4")).toBeInTheDocument();
    expect(screen.getByText("Conceptual · Published · Revision 1")).toBeInTheDocument();
    await userEvent.click(screen.getByText("الخدمات الحكومية"));
    expect(navigate).toHaveBeenCalledWith("/data-models/m2");
  });

  it("says when there are no models", async () => {
    vi.mocked(api.get).mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText("No data models yet.")).toBeInTheDocument();
  });

  it("shows a load error", async () => {
    vi.mocked(api.get).mockRejectedValue(new Error("Forbidden"));
    renderPage();
    expect(await screen.findByText("Forbidden")).toBeInTheDocument();
  });

  it("creates a model of the chosen kind and opens it", async () => {
    vi.mocked(api.post).mockResolvedValue({ ...MODELS[0], id: "new" });
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: /New data model$/ }));
    const create = screen.getAllByRole("button", { name: "New data model" }).at(-1)!;
    expect(create).toBeDisabled();
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "  Billing ");
    await userEvent.click(screen.getByRole("combobox", { name: "Kind" }));
    await userEvent.click(await screen.findByRole("option", { name: "Physical" }));
    await userEvent.click(create);
    expect(api.post).toHaveBeenCalledWith("/data-models", { name: "Billing", kind: "physical" });
    expect(navigate).toHaveBeenCalledWith("/data-models/new");
  });

  it("shows why a create failed, and Cancel closes the dialog", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("Name already used"));
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: /New data model$/ }));
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Dup");
    await userEvent.click(screen.getAllByRole("button", { name: "New data model" }).at(-1)!);
    expect(await screen.findByText("Name already used")).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await screen.findByRole("button", { name: /New data model$/ })).toBeInTheDocument();
  });

  it("offers no create button without the edit permission", async () => {
    auth.permissions = { "data_models.view": true };
    renderPage();
    await screen.findByText("Customer orders");
    expect(screen.queryByRole("button", { name: /New data model/ })).not.toBeInTheDocument();
  });
});
