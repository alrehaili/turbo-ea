import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/client")>();
  return { ...actual, api: { get: vi.fn(), put: vi.fn() } };
});

import { api } from "@/api/client";
import { invalidateUserOptions } from "@/components/UserMultiSelect";
import type { DmAccess } from "@/types";
import ShareModelDialog from "./ShareModelDialog";

const USERS = [
  { id: "u1", display_name: "Owner Person", email: "o@x" },
  { id: "u2", display_name: "Ana Reader", email: "a@x" },
  { id: "u3", display_name: "Bo Editor", email: "b@x" },
];

function access(over: Partial<DmAccess> = {}): DmAccess {
  return {
    access: "open",
    owner: { id: "u1", display_name: "Owner Person" },
    shares: [],
    can_change_owner: false,
    ...over,
  };
}

function mockGet(a: DmAccess) {
  vi.mocked(api.get).mockImplementation(async (path: string) => (path === "/users" ? USERS : a));
}

function renderDialog(onSaved = vi.fn(), onClose = vi.fn()) {
  render(
    <ShareModelDialog open modelId="m1" modelName="Sales" onClose={onClose} onSaved={onSaved} />,
  );
  return { onSaved, onClose };
}

beforeEach(() => {
  invalidateUserOptions();
  vi.mocked(api.get).mockReset();
  vi.mocked(api.put).mockReset().mockResolvedValue(access());
});

describe("ShareModelDialog", () => {
  it("shows the owner, the mode and the people it is shared with", async () => {
    mockGet(access({ access: "restricted", shares: [{ user_id: "u2", display_name: "Ana Reader", level: "view" }] }));
    renderDialog();
    expect(await screen.findByText("Owner: Owner Person")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Restricted/ })).toBeChecked();
    const people = screen.getByRole("list", { name: "Shared with" });
    expect(within(people).getByText("Ana Reader")).toBeInTheDocument();
    expect(within(people).getByRole("combobox", { name: "Access for Ana Reader" })).toHaveTextContent("View");
    // Only an administrator gets an owner picker.
    expect(screen.queryByRole("combobox", { name: "Owner" })).not.toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith("/data-models/m1/access", expect.anything());
  });

  it("restricts the model, adds a person, raises them to Edit and saves", async () => {
    mockGet(access());
    const { onSaved } = renderDialog();
    expect(await screen.findByText("Not shared with anyone yet.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: /Restricted/ }));

    await userEvent.click(screen.getByRole("combobox", { name: "Add people" }));
    // The owner is not offered: they hold the model already.
    expect(await screen.findByRole("option", { name: /Bo Editor/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Owner Person/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("option", { name: /Bo Editor/ }));

    const people = await screen.findByRole("list", { name: "Shared with" });
    await userEvent.click(within(people).getByRole("combobox", { name: "Access for Bo Editor" }));
    await userEvent.click(await screen.findByRole("option", { name: "Edit" }));

    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith("/data-models/m1/access", {
        access: "restricted",
        shares: [{ user_id: "u3", level: "edit" }],
      }),
    );
    expect(onSaved).toHaveBeenCalledWith("restricted");
  });

  it("removes a person and notes that an open model ignores the list", async () => {
    mockGet(access({ shares: [{ user_id: "u2", display_name: "Ana Reader", level: "edit" }] }));
    renderDialog();
    expect(await screen.findByText(/has no effect until you restrict it/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Remove Ana Reader" }));
    expect(screen.getByText("Not shared with anyone yet.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith("/data-models/m1/access", { access: "open", shares: [] }),
    );
  });

  it("lets an administrator hand the model to another owner", async () => {
    mockGet(access({ can_change_owner: true }));
    renderDialog();
    const owner = await screen.findByRole("combobox", { name: "Owner" });
    await waitFor(() => expect(owner).toHaveValue("Owner Person"));
    await userEvent.click(owner);
    await userEvent.click(await screen.findByRole("option", { name: "Ana Reader" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith("/data-models/m1/access", {
        access: "open",
        shares: [],
        change_owner: true,
        owner_id: "u2",
      }),
    );
  });

  it("keeps the dialog open and shows why when saving fails", async () => {
    mockGet(access());
    vi.mocked(api.put).mockRejectedValue(new Error("A person named is not an active user"));
    const { onClose, onSaved } = renderDialog();
    await screen.findByText("Not shared with anyone yet.");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("A person named is not an active user")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });
});
