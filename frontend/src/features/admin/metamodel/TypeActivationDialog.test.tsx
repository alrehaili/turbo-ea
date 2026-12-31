/** Activating and deactivating a building block: one question, or what is in the way. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@/i18n";
import { api, ApiError } from "@/api/client";
import type { CardType } from "@/types";
import TypeActivationDialog, { type ActivationBlocker } from "./TypeActivationDialog";

vi.mock("@/api/client", async (original) => ({
  ...(await original<typeof import("@/api/client")>()),
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const type = (key: string, label: string, is_hidden = false) => ({ key, label, is_hidden }) as CardType;
const PHASE = type("Phase", "Phase");
const cards: ActivationBlocker = { reason: "cards", count: 3, items: [], archived: 1 };
const step: ActivationBlocker = { reason: "required_by", count: 1, items: [{ key: "Step", label: "Step" }] };

function open(cardType: CardType | null, blockers: ActivationBlocker[] = []) {
  vi.mocked(api.get).mockResolvedValue({ key: "Phase", active: true, blockers });
  const onClose = vi.fn();
  const onChanged = vi.fn();
  render(
    <TypeActivationDialog
      cardType={cardType}
      types={[PHASE, type("Step", "Journey step")]}
      onClose={onClose}
      onChanged={onChanged}
    />,
  );
  return { onClose, onChanged, user: userEvent.setup() };
}

beforeEach(() => vi.clearAllMocks());

describe("TypeActivationDialog", () => {
  it("shows nothing and asks nothing until a building block is chosen", () => {
    open(null);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api.get).not.toHaveBeenCalled();
  });

  it("deactivates a building block nothing uses", async () => {
    vi.mocked(api.patch).mockResolvedValue({});
    const { user, onClose, onChanged } = open(PHASE);
    expect(screen.getByText("Deactivate Phase?")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Deactivate" })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Deactivate" }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(api.patch).toHaveBeenCalledWith("/metamodel/types/Phase", { is_hidden: true });
    expect(vi.mocked(api.get).mock.calls[0][0]).toBe("/metamodel/types/Phase/activation");
  });

  it("activates an inactive one", async () => {
    vi.mocked(api.patch).mockResolvedValue({});
    const { user } = open(type("Phase", "Phase", true));
    await user.click(await screen.findByRole("button", { name: "Activate" }));
    expect(api.patch).toHaveBeenCalledWith("/metamodel/types/Phase", { is_hidden: false });
  });

  it("says what stands in the way, by the names of today, and offers no button", async () => {
    open(PHASE, [cards, step]);
    expect(await screen.findByText("It is in use, so it cannot be deactivated.")).toBeInTheDocument();
    expect(screen.getByText("It has 3 cards. 1 of them is archived.")).toBeInTheDocument();
    expect(screen.getByText("Journey step")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Deactivate" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
  });

  it("shows what came up in the meantime when the save is refused", async () => {
    vi.mocked(api.patch).mockRejectedValue(
      new ApiError("blocked", 409, { error: "type_activation_blocked", blockers: [step] }),
    );
    const { user, onClose, onChanged } = open(PHASE);
    await user.click(await screen.findByRole("button", { name: "Deactivate" }));
    expect(await screen.findByText("Journey step")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Deactivate" })).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("stays open with the reason after another failure, ready to try again", async () => {
    vi.mocked(api.patch).mockRejectedValue(new Error("offline"));
    const { user, onClose } = open(PHASE);
    await user.click(await screen.findByRole("button", { name: "Deactivate" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Deactivate" })).toBeEnabled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("offers nothing when it cannot check what uses the building block", async () => {
    vi.mocked(api.get).mockRejectedValue(new Error("offline"));
    render(<TypeActivationDialog cardType={PHASE} types={[]} onClose={vi.fn()} onChanged={vi.fn()} />);
    expect(await screen.findByText(/Could not check what uses this building block/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Deactivate" })).not.toBeInTheDocument();
  });
});
