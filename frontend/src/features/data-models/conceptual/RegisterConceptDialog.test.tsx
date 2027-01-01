/** Registering a concept: what will happen is shown first, and never a silent duplicate. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const state = vi.hoisted(() => ({
  items: [] as { id: string; name: string; type: string; description?: string }[],
  user: { permissions: { "*": true } } as Record<string, unknown>,
  refetch: vi.fn(),
}));
vi.mock("@/hooks/useApiQuery", () => ({
  useApiQuery: () => ({ data: { items: state.items }, loading: false, error: null, refetch: state.refetch }),
}));
vi.mock("@/hooks/AuthContext", () => ({ useAuthContext: () => ({ user: state.user }) }));
vi.mock("@/hooks/useMetamodel", () => ({
  useMetamodel: () => ({
    types: [
      { key: "DataObject", label: "Data Object", translations: {} },
      { key: "BusinessObject", label: "Business Object", translations: {} },
      { key: "Gone", label: "Hidden type", is_hidden: true, translations: {} },
    ],
  }),
}));
vi.mock("@/components/CardPicker", () => ({
  default: ({ onChange, label }: { onChange: (c: unknown) => void; label: string }) => (
    <button onClick={() => onChange({ id: "far", name: "Vendor", type: "DataObject" })}>{label}</button>
  ),
}));
vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api: { post: vi.fn(), get: vi.fn() },
}));

import { api } from "@/api/client";
import RegisterConceptDialog from "./RegisterConceptDialog";

const concept = { id: "c1", name: "Supplier", definition: "Who we buy from" };
const link = (cardId: string) => [{ op: "trace.create", entity_id: "c1", card_id: cardId, mapping_kind: "realizes_concept" }];
const show = (over: Partial<Parameters<typeof RegisterConceptDialog>[0]> = {}) => {
  const props = { concept, conceptTypes: ["DataObject"], onRun: vi.fn().mockResolvedValue(true), onClose: vi.fn(), ...over };
  render(<RegisterConceptDialog {...props} />);
  return props;
};
const button = (name: string) => screen.getByRole("button", { name });
const radio = (name: string | RegExp) => screen.getByRole("radio", { name });

beforeEach(() => {
  state.items = [];
  state.user = { permissions: { "*": true } };
  state.refetch.mockReset();
  vi.mocked(api.post).mockReset().mockResolvedValue({ id: "new-card" });
  vi.mocked(api.get).mockReset().mockResolvedValue({ items: [] });
});

describe("RegisterConceptDialog", () => {
  it("shows the card and the link first, then creates one card and links it", async () => {
    const { onRun, onClose } = show();
    const preview = within(screen.getByTestId("register-preview"));
    for (const text of ["Supplier", "Data Object", "Who we buy from"]) expect(preview.getByText(text)).toBeInTheDocument();
    expect(screen.getByTestId("register-link-preview")).toHaveTextContent("Supplier (Concept)realizes");
    expect(screen.getByTestId("register-link-preview")).toHaveTextContent("Supplier (Data Object)");
    expect(screen.getByText("No card with a similar name was found.")).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
    await userEvent.click(button("Create card and link"));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(api.post).toHaveBeenCalledWith("/cards", { type: "DataObject", name: "Supplier", description: "Who we buy from" });
    expect(onRun).toHaveBeenCalledWith(link("new-card"));
  });

  it("does nothing on Cancel", async () => {
    const { onRun, onClose } = show();
    await userEvent.click(button("Cancel"));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(api.post).not.toHaveBeenCalled();
    expect(onRun).not.toHaveBeenCalled();
  });

  it("starts on linking when a card may be the same thing, and links only the one picked", async () => {
    state.items = [
      { id: "old", name: "Supplier", type: "DataObject", description: "A vendor" },
      { id: "far", name: "Contract", type: "DataObject" },
    ];
    const { onRun, onClose } = show();
    expect(radio("Link to an existing card")).toBeChecked();
    expect(screen.queryByText(/Contract/)).toBeNull();
    expect(button("Link to this card")).toBeDisabled();
    expect(screen.queryByTestId("register-link-preview")).toBeNull();
    await userEvent.click(radio(/Supplier · Data Object/));
    expect(radio("Link to an existing card")).toBeChecked();
    expect(screen.getByTestId("register-link-preview")).toBeInTheDocument();
    await userEvent.click(button("Link to this card"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onRun).toHaveBeenCalledWith(link("old"));
    expect(api.post).not.toHaveBeenCalled();
  });

  it("links a card found under another name", async () => {
    const { onRun } = show();
    await userEvent.click(radio("Link to an existing card"));
    await userEvent.click(button("Inventory card"));
    await userEvent.click(button("Link to this card"));
    await waitFor(() => expect(onRun).toHaveBeenCalledWith(link("far")));
    expect(api.post).not.toHaveBeenCalled();
  });

  it("registers a second card of the same name only when the person says it is something else", async () => {
    state.items = [{ id: "old", name: "supplier", type: "DataObject" }];
    vi.mocked(api.get).mockResolvedValue({ items: state.items });
    show();
    await userEvent.click(radio("Register a new card"));
    expect(button("Create card and link")).toBeDisabled();
    await userEvent.click(screen.getByRole("checkbox", { name: /is something else/ }));
    await userEvent.click(button("Create card and link"));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
  });

  it("stops when someone registered the same name meanwhile", async () => {
    vi.mocked(api.get).mockResolvedValue({ items: [{ id: "late", name: "Supplier", type: "DataObject" }] });
    const { onRun } = show();
    await userEvent.click(button("Create card and link"));
    expect(await screen.findByText(/was added a moment ago/)).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
    expect(onRun).not.toHaveBeenCalled();
    expect(state.refetch).toHaveBeenCalledTimes(1);
    expect(radio("Link to an existing card")).toBeChecked();
  });

  it("offers only visible concept types this person may create", async () => {
    state.user = { permissions: { "inventory.create": true }, type_permissions: { DataObject: { "inventory.create": false } } };
    show({ conceptTypes: ["DataObject", "BusinessObject", "Gone"] });
    // One type is left, so there is nothing to choose.
    expect(screen.queryByRole("combobox", { name: "Card type" })).toBeNull();
    expect(within(screen.getByTestId("register-preview")).getByText("Business Object")).toBeInTheDocument();
    await userEvent.click(button("Create card and link"));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/cards", expect.objectContaining({ type: "BusinessObject" })));
  });

  it("leaves linking to a person who may not create any", () => {
    state.user = { permissions: {} };
    show();
    expect(radio("Register a new card")).toBeDisabled();
    expect(radio("Link to an existing card")).toBeChecked();
    expect(screen.getByText(/You may not create cards/)).toBeInTheDocument();
  });

  it("retries the link without creating a second card", async () => {
    const { onRun, onClose } = show({ onRun: vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true) });
    await userEvent.click(button("Create card and link"));
    expect(await screen.findByText("The concept could not be linked to the card. Try again.")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.click(await screen.findByRole("button", { name: "Link the created card" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(onRun).toHaveBeenCalledTimes(2);
  });
});
