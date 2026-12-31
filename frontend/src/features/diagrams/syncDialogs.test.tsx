/** The two confirmation steps of the editor: the sync preview and the choice of existing relationships. */
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/hooks/useMetamodel", () => ({
  useMetamodel: () => ({
    types: [
      { key: "Application", label: "Application" },
      { key: "ITComponent", label: "IT Component" },
    ],
    relationTypes: [
      { key: "uses", label: "uses", source_type_key: "Application", target_type_key: "ITComponent" },
      { key: "feeds", label: "feeds", source_type_key: "Application", target_type_key: "Application" },
    ],
  }),
}));

import type { Relation } from "@/types";
import ShowRelationsDialog from "./ShowRelationsDialog";
import SyncPreviewDialog from "./SyncPreviewDialog";
import type { SyncItem } from "./syncPlan";

const CARD = { kind: "createCard", cellId: "c1", card: { cellId: "c1", type: "Application", name: "Portal" } } as unknown as SyncItem;
const REL = {
  kind: "createRelation",
  cellId: "e1",
  relation: { relationType: "uses", relationLabel: "", sourceName: "Server", targetName: "CRM", reversed: true },
} as unknown as SyncItem;
const REMOVAL = {
  kind: "deleteRelation",
  cellId: "e9",
  removal: { relationType: "feeds", relationLabel: "feeds", sourceName: "A", targetName: "B" },
} as unknown as SyncItem;

function preview(plan: SyncItem[] | null, syncing = false) {
  const onConfirm = vi.fn();
  const onClose = vi.fn();
  render(<SyncPreviewDialog plan={plan} syncing={syncing} onConfirm={onConfirm} onClose={onClose} />);
  return { onConfirm, onClose, user: userEvent.setup() };
}

describe("SyncPreviewDialog", () => {
  it("lists each change by what it does and sends the confirmed rows", async () => {
    const { onConfirm, user } = preview([CARD, REL]);
    expect(screen.getByTestId("sync-preview-createCard")).toHaveTextContent("Portal (Application)");
    // Read in the type's own direction, whichever way the line was drawn.
    expect(screen.getByTestId("sync-preview-createRelation")).toHaveTextContent(/CRM\s*— uses.*Server/);
    expect(screen.queryByTestId("sync-preview-deleteRelation")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Apply 2 changes to the Inventory" }));
    expect(onConfirm).toHaveBeenCalledWith([CARD, REL]);
  });

  it("says why a row is skipped and leaves it out", async () => {
    const blocked = { ...REL, blocked: "typesNotAllowed" } as SyncItem;
    const { onConfirm, user } = preview([CARD, blocked]);
    expect(
      within(screen.getByTestId("sync-preview-createRelation")).getByText(/does not allow this relationship/),
    ).toBeInTheDocument();
    expect(screen.getByText(/1 change cannot be made/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Apply 1 change to the Inventory" }));
    expect(onConfirm).toHaveBeenCalledWith([CARD]);
  });

  it("cannot be confirmed when nothing is allowed, or while it is running", () => {
    preview([{ ...CARD, blocked: "noPermission" } as SyncItem]);
    expect(screen.getByRole("button", { name: /^Apply 0/ })).toBeDisabled();
  });

  it("locks both buttons while syncing", () => {
    preview([CARD], true);
    expect(screen.getByRole("button", { name: /Apply 1/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
  });

  it("warns that a deletion reaches everyone, and only then", () => {
    preview([REMOVAL]);
    expect(screen.getByText(/removed from the Inventory for everyone/)).toBeInTheDocument();
  });

  it("has no deletion warning for additions, and cancels without sending", async () => {
    const { onClose, onConfirm, user } = preview([CARD]);
    expect(screen.queryByText(/for everyone/)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("stays closed without a plan", () => {
    preview(null);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("ShowRelationsDialog", () => {
  const relations = [
    { id: "1", type: "uses" },
    { id: "2", type: "feeds" },
    { id: "3", type: "feeds" },
  ] as Relation[];

  it("draws the kinds left ticked", async () => {
    const user = userEvent.setup();
    const onShow = vi.fn();
    render(
      <ShowRelationsDialog relations={relations} cardCount={4} fromSelection={false} onClose={vi.fn()} onShow={onShow} />,
    );
    expect(screen.getByText(/between the 4 cards on this page/)).toBeInTheDocument();
    const feeds = screen.getByRole("checkbox", { name: "Application — feeds — Application (2)" });
    expect(screen.getByRole("button", { name: "Show 3 relationships" })).toBeEnabled();
    await user.click(feeds);
    await user.click(screen.getByRole("button", { name: "Show 1 relationship" }));
    expect(onShow).toHaveBeenCalledWith([relations[0]]);
    await user.click(screen.getByRole("checkbox", { name: "Application — uses — IT Component (1)" }));
    expect(screen.getByRole("button", { name: "Show 0 relationships" })).toBeDisabled();
    await user.click(feeds);
    expect(screen.getByRole("button", { name: "Show 2 relationships" })).toBeEnabled();
  });

  it("says when it looks at the selected cards only", () => {
    render(<ShowRelationsDialog relations={relations} cardCount={2} fromSelection onClose={vi.fn()} onShow={vi.fn()} />);
    expect(screen.getByText(/between the 2 selected cards/)).toBeInTheDocument();
  });
});
