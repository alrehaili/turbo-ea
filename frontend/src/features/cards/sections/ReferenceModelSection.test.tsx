import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import "@/i18n";

const auth = vi.hoisted(() => ({ permissions: {} as Record<string, boolean> }));
vi.mock("@/hooks/AuthContext", () => ({
  useAuthContext: () => ({ user: { id: "u1", permissions: auth.permissions } }),
}));
vi.mock("@/api/client", async (original) => ({
  ...(await original<typeof import("@/api/client")>()),
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

import { api } from "@/api/client";
import { invalidateActiveReferenceModels } from "@/hooks/useActiveReferenceModels";
import type { Card, CardReferenceMapping, CardReferenceMappings } from "@/types";
import ReferenceModelSection from "./ReferenceModelSection";

const card = { id: "c1", name: "Licensing", type: "BusinessCapability" } as Card;
const mapping = (extra: Partial<CardReferenceMapping> = {}): CardReferenceMapping => ({
  id: "m1",
  source: "explicit",
  domain: "business",
  mapping_type: "primary",
  mapping_status: "confirmed",
  rationale: null,
  confidence: null,
  item: { id: "i1", code: "B1", name: "Citizen services" },
  ...extra,
});
const MODEL = { id: "rm", name: "Sample", version: "1.0" };
const ITEMS = [
  { id: "i1", code: "B1", name: "Citizen services" },
  { id: "i2", code: "B2", name: "Shared administration" },
];

function answer(body: Partial<CardReferenceMappings>) {
  vi.mocked(api.get).mockImplementation(async (path: string) =>
    path.endsWith("/mappings")
      ? {
          domain: "business",
          model: MODEL,
          mappings: [],
          unmatched_code: null,
          unpublished: 0,
          ...body,
        }
      : { items: ITEMS },
  );
}
const show = (embedded = false) =>
  render(
    <MemoryRouter>
      <ReferenceModelSection card={card} embedded={embedded} />
    </MemoryRouter>,
  );
const loaded = () => waitFor(() => expect(api.get).toHaveBeenCalled());

beforeEach(() => {
  vi.clearAllMocks();
  invalidateActiveReferenceModels();
  auth.permissions = {};
});

describe("ReferenceModelSection", () => {
  it("names the element beside its code and links to it", async () => {
    answer({ mappings: [mapping({ mapping_status: "proposed" })] });
    show();
    const link = await screen.findByRole("link", { name: "Citizen services" });
    expect(link).toHaveAttribute("href", "/reference-models/business?selected=i1");
    expect(screen.getByText("B1")).toBeInTheDocument();
    expect(screen.getByText("Proposed")).toBeInTheDocument();
    // A reader is offered no change.
    expect(screen.queryByRole("button", { name: /Map to a reference/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Citizen services$/ })).toBeNull();
  });

  it("says the card is not mapped, and that its code is unknown", async () => {
    answer({ unmatched_code: "ZZ", unpublished: 2 });
    show();
    expect(
      await screen.findByText("This card is not mapped to Sample 1.0 yet."),
    ).toBeInTheDocument();
    expect(screen.getByText("The code ZZ is not in Sample.")).toBeInTheDocument();
    expect(
      screen.getByText("2 mappings belong to models that are not published."),
    ).toBeInTheDocument();
  });

  it("stays away where it has nothing to say", async () => {
    answer({ model: null });
    const { container, unmount } = show();
    await loaded();
    expect(container).toBeEmptyDOMElement();
    unmount();
    answer({ domain: null });
    const other = show();
    await loaded();
    expect(other.container).toBeEmptyDOMElement();
  });

  it("sends somebody who manages the models to publish one", async () => {
    auth.permissions = { "reference_models.manage": true };
    answer({ model: null });
    show();
    expect(await screen.findByRole("link", { name: "Manage models" })).toHaveAttribute(
      "href",
      "/reference-models/manage",
    );
  });

  it("maps the card to an element found by name", async () => {
    auth.permissions = { "reference_models.map": true };
    answer({ mappings: [mapping()] });
    vi.mocked(api.post).mockResolvedValue({});
    const user = userEvent.setup();
    show(true);
    await user.click(await screen.findByRole("button", { name: /Map to a reference element/ }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled();
    await user.type(dialog.getByRole("combobox", { name: /Element, by code or name/ }), "s");
    // The element the card already has is not offered again.
    const options = await screen.findAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual(["B2Shared administration"]);
    await user.click(options[0]);
    await user.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/reference-models/items/i2/mappings",
        expect.objectContaining({ card_id: "c1" }),
      ),
    );
  });

  it("beside the code field, leaves out what the field already says", async () => {
    answer({ mappings: [mapping({ id: null, source: "code" })], unmatched_code: null });
    show(true);
    expect(await screen.findByText("Mapped elements")).toBeInTheDocument();
    expect(screen.queryByText("Citizen services")).not.toBeInTheDocument();
    expect(screen.queryByText(/is not mapped to/)).not.toBeInTheDocument();
  });
});
