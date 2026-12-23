import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CircularLinksSection from "./CircularLinksSection";

vi.mock("@/api/client", () => ({
  api: { get: vi.fn() },
  isAbortError: (e: unknown) => e instanceof Error && e.name === "AbortError",
}));
vi.mock("@/hooks/useMetamodel", () => ({ useMetamodel: vi.fn() }));

import { api } from "@/api/client";
import { useMetamodel } from "@/hooks/useMetamodel";

const card = (id: string, name: string) => ({ id, name, type: "Application" });
const PAIR = {
  policy: "warn",
  size: 2,
  cards: [card("1", "Portal"), card("2", "Billing")],
  links: ["dependsOn", "dependsOn"],
};

function renderWith(circles: unknown[], total = circles.length) {
  vi.mocked(api.get).mockResolvedValue({ total, circles });
  const onOpenCard = vi.fn();
  const view = render(<CircularLinksSection onOpenCard={onOpenCard} />);
  return { onOpenCard, ...view };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useMetamodel).mockReturnValue({
    relationTypes: [{ key: "dependsOn", label: "Depends On" }],
  } as never);
});

describe("CircularLinksSection", () => {
  it("names every card and link on the way round, back to the first", async () => {
    const { onOpenCard } = renderWith([PAIR]);
    expect(await screen.findByText("Circular links (1)")).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith("/reports/circular-relations", expect.anything());
    expect(screen.getAllByText("Depends On")).toHaveLength(2);
    expect(screen.getAllByText("Portal")).toHaveLength(2);
    expect(screen.getByText("Review")).toBeInTheDocument();
    expect(screen.queryByText(/cards in total/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Billing" }));
    expect(onOpenCard).toHaveBeenCalledWith("2");
  });

  it("marks a forbidden circle, names the parent link and counts the rest of the group", async () => {
    renderWith([{ ...PAIR, policy: "prevent", size: 5, links: ["parent_id", "successor_id"] }], 7);
    expect(await screen.findByText("Not allowed")).toBeInTheDocument();
    expect(screen.getByText("is the parent of")).toBeInTheDocument();
    expect(screen.getByText("is the successor of")).toBeInTheDocument();
    expect(screen.getByText("5 cards in total")).toBeInTheDocument();
    expect(screen.getByText("Circular links (7)")).toBeInTheDocument();
    expect(screen.getByText("Showing 1 of 7")).toBeInTheDocument();
  });

  it("renders nothing without a circle", async () => {
    const { container } = renderWith([]);
    await waitFor(() => expect(api.get).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
