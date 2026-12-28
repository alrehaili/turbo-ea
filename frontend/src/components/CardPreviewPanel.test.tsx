import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";

vi.mock("@/api/client", () => ({
  api: { get: vi.fn() },
  isAbortError: () => false,
}));
vi.mock("@/hooks/AuthContext", () => ({ useOptionalAuthUser: () => null }));
vi.mock("@/hooks/useCurrency", () => ({
  useCurrency: () => ({ fmt: { format: (v: number) => `$${v}` }, symbol: "$" }),
}));
vi.mock("@/features/cards/sections", () => ({ DataQualityPill: () => null }));

const mm = vi.hoisted(() => {
  const app = {
    key: "Application",
    label: "Application",
    icon: "apps",
    color: "#0f7eb5",
    subtypes: [{ key: "agent", label: "Agent", hidden_fields: ["secret"] }],
    fields_schema: [
      {
        section: "Info",
        fields: [
          { key: "owner", label: "Owner", type: "text" },
          { key: "secret", label: "Secret", type: "text" },
        ],
      },
    ],
    section_config: {},
  };
  const goal = { ...app, key: "Objective", label: "Objective", fields_schema: [], subtypes: [] };
  const types = [app, goal];
  return {
    types,
    relationTypes: [
      {
        key: "supports",
        label: "supports",
        reverse_label: "is supported by",
        source_type_key: "Application",
        target_type_key: "Objective",
      },
    ],
    getType: (k: string) => types.find((x) => x.key === k),
  };
});
vi.mock("@/hooks/useMetamodel", () => ({ useMetamodel: () => mm }));

import { api } from "@/api/client";
import CardPreviewPanel from "./CardPreviewPanel";

const CARD = {
  id: "c1",
  name: "Portal",
  type: "Application",
  subtype: "agent",
  status: "ACTIVE",
  description: "<p>Sells <b>things</b></p>",
  approval_status: "DRAFT",
  data_quality: 40,
  lifecycle: {},
  attributes: { owner: "Ann", secret: "hush" },
};
const rel = (n: number, lifecycle?: Record<string, string>) => ({
  id: `r${n}`,
  type: "supports",
  source_id: "c1",
  target_id: `g${n}`,
  source: { id: "c1", name: "Portal", type: "Application" },
  target: { id: `g${n}`, name: `Goal ${n}`, type: "Objective" },
  lifecycle,
});

let relations: unknown[] = [];
beforeEach(() => {
  vi.clearAllMocks();
  relations = [];
  vi.mocked(api.get).mockImplementation(((path: string) =>
    Promise.resolve(path.startsWith("/relations") ? relations : CARD)) as never);
});

function setup(cardId: string | null = "c1") {
  const cb = { onClose: vi.fn(), onShowCard: vi.fn(), onOpenFullCard: vi.fn() };
  render(
    <MemoryRouter>
      <CardPreviewPanel cardId={cardId} {...cb} />
    </MemoryRouter>,
  );
  return cb;
}

describe("CardPreviewPanel", () => {
  it("names the card, takes the focus and shows its visible facts, with nothing to edit", async () => {
    setup();
    const heading = await screen.findByRole("heading", { name: "Portal" });
    expect(heading).toHaveFocus();
    expect(screen.getByText("Application · Agent")).toBeInTheDocument();
    expect(screen.getByText("Sells things")).toBeInTheDocument();
    const facts = screen.getByTestId("key-facts");
    expect(within(facts).getByText("Ann")).toBeInTheDocument();
    // Hidden for the subtype: neither the field nor its value.
    expect(screen.queryByText("Secret")).not.toBeInTheDocument();
    expect(screen.queryByText("hush")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Edit/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
  });

  it("groups the connections in effect, names the first three and opens one in place", async () => {
    relations = [rel(1), rel(2), rel(3), rel(4), rel(5, { endOfLife: "2001-01-01" })];
    const { onShowCard } = setup();
    const group = await screen.findByTestId("preview-connection-group");
    expect(within(group).getByText("supports Objective (4)")).toBeInTheDocument();
    expect(within(group).getAllByRole("button")).toHaveLength(3);
    expect(within(group).getByText("and 1 more")).toBeInTheDocument();
    await userEvent.click(within(group).getByRole("button", { name: "Goal 2" }));
    expect(onShowCard).toHaveBeenCalledExactlyOnceWith("g2");
  });

  it("says when there are no connections", async () => {
    setup();
    expect(await screen.findByText("No connections yet.")).toBeInTheDocument();
  });

  it("links to the full card and reports only a click that leaves this page", async () => {
    const { onOpenFullCard } = setup();
    const link = await screen.findByRole("link", { name: /Open full card/ });
    expect(link).toHaveAttribute("href", "/cards/c1");
    fireEvent.click(link, { ctrlKey: true });
    expect(onOpenFullCard).not.toHaveBeenCalled();
    fireEvent.click(link);
    expect(onOpenFullCard).toHaveBeenCalledExactlyOnceWith("c1");
  });

  it("closes on Escape and on its button", async () => {
    const { onClose } = setup();
    fireEvent.keyDown(await screen.findByRole("heading", { name: "Portal" }), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: "Close preview" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("shows why a card did not load, without a way to it", async () => {
    vi.mocked(api.get).mockRejectedValue(new Error("Card not found"));
    setup();
    expect((await screen.findAllByText("Card not found")).length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: /Open full card/ })).not.toBeInTheDocument();
  });

  it("asks for nothing while closed", () => {
    setup(null);
    expect(api.get).not.toHaveBeenCalled();
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
  });
});
