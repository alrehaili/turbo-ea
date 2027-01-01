/** One card of the gallery: the facts under the picture and the two buttons over it. */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { DiagramSummary } from "@/types";

vi.mock("@/hooks/useDateFormat", () => ({ useDateFormat: () => ({ formatDate: (iso: string) => `day ${iso}` }) }));
vi.mock("./DiagramThumbnail", () => ({ default: () => <div>picture</div> }));

import DiagramCard from "./DiagramCard";

const DIAGRAM: DiagramSummary = {
  id: "d1",
  name: "Landscape",
  card_ids: ["a", "b"],
  card_count: 5,
  created_by_name: "Ada Admin",
  is_favorite: true,
  updated_at: "2026-01-02",
};

function show(diagram: Partial<DiagramSummary> = {}) {
  const on = { onOpen: vi.fn(), onMenu: vi.fn(), onToggleFavorite: vi.fn() };
  render(<DiagramCard diagram={{ ...DIAGRAM, ...diagram }} {...on} />);
  return { ...on, user: userEvent.setup() };
}

describe("DiagramCard", () => {
  it("says when it changed, whose it is, what is on it and what it is linked to", () => {
    show();
    expect(screen.getByRole("heading", { name: "Landscape" })).toHaveAttribute("title", "Landscape");
    for (const text of ["Updated day 2026-01-02", "Ada Admin", "5 cards on the canvas", "2 related cards"]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    expect(screen.getByText("person")).toBeInTheDocument();
  });

  it("leaves out what it does not know", () => {
    show({ updated_at: undefined, created_by_name: null, card_count: 0, card_ids: undefined as unknown as string[] });
    expect(screen.queryByText(/Updated/)).toBeNull();
    expect(screen.queryByText("person")).toBeNull();
    expect(screen.queryByText(/related card/)).toBeNull();
    expect(screen.getByText("No Inventory cards on the canvas")).toBeInTheDocument();
  });

  it("shows a favorite as a filled, pressed star that can be taken back", async () => {
    const { user, onToggleFavorite, onOpen } = show();
    const star = screen.getByRole("button", { name: "Remove from favorites" });
    expect(star).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("star").style.fontVariationSettings).toBe("'FILL' 1");
    await user.click(star);
    expect(onToggleFavorite).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("shows any other diagram with an open star", () => {
    show({ is_favorite: false });
    expect(screen.getByRole("button", { name: "Add to favorites" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("star").style.fontVariationSettings ?? "").toBe("");
  });

  it("opens the diagram, and its menu at the button", async () => {
    const { user, onOpen, onMenu } = show();
    await user.click(screen.getByText("picture"));
    expect(onOpen).toHaveBeenCalledTimes(1);
    const menu = screen.getByRole("button", { name: "Options for Landscape" });
    await user.click(menu);
    expect(onMenu).toHaveBeenCalledWith(menu);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Options for Landscape");
  });

  it("keeps the buttons on the picture and the cards of a row the same height", () => {
    show();
    const title = screen.getByRole("heading", { name: "Landscape" });
    expect(title).toHaveStyle({ textAlign: "left", overflow: "hidden" });
    expect(title.parentElement).toHaveStyle({ display: "flex", flexDirection: "column" });
    expect(title.closest(".MuiCardActionArea-root")).toHaveStyle({
      display: "flex",
      flexDirection: "column",
      alignItems: "stretch",
      justifyContent: "flex-start",
    });
    expect(title.closest(".MuiCard-root")).toHaveStyle({
      display: "flex",
      flexDirection: "column",
      position: "relative",
    });
    expect(screen.getByText("person").parentElement).toHaveStyle({ display: "flex" });
  });
});
