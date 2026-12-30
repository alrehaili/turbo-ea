import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@/i18n";
import { api } from "@/api/client";
import type { NoraUpdate, NoraUpdateType } from "@/types";
import NoraUpdatesPanel from "./NoraUpdatesPanel";

vi.mock("@/api/client", async (original) => ({
  ...(await original<typeof import("@/api/client")>()),
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const type = (extra: Partial<NoraUpdateType>): NoraUpdateType => ({
  key: "DataObject",
  label: "Data Object",
  is_hidden: false,
  sections: [],
  moved: [],
  renamed: [],
  hidden_fields: [],
  weights: [],
  local_fields: [],
  kept_visible: [],
  section_names: [],
  kept_sections: [],
  scores: null,
  ...extra,
});
const LAYOUT: NoraUpdate = {
  update: "layout",
  version: 1,
  pending: true,
  digest: "d1",
  types: [
    type({
      is_hidden: true,
      sections: ["Data Information", "Usage & Rules"],
      moved: [{ field: "Retention", from: "NORA Alignment", to: "Usage & Rules" }],
      renamed: [{ old: "PII Flag", new: "Personal data" }],
      hidden_fields: ["PII"],
      local_fields: ["Local Note"],
      kept_visible: ["Old flag"],
    }),
  ],
};
const WEIGHTS: NoraUpdate = {
  update: "weights",
  version: 1,
  pending: true,
  digest: "d2",
  types: [
    type({
      label: "Server",
      weights: [{ field: "Capital Cost", old: 20, new: 1 }],
      scores: { cards: 4, before: 32.8, after: 26.5, up: 1, down: 2 },
    }),
  ],
};
const answer = (updates: NoraUpdate[]) => vi.mocked(api.get).mockResolvedValue(updates);

beforeEach(() => vi.clearAllMocks());

describe("NoraUpdatesPanel", () => {
  it("shows nothing once both updates are applied", async () => {
    answer([
      { ...LAYOUT, pending: false },
      { ...WEIGHTS, pending: false },
    ]);
    const { container } = render(<NoraUpdatesPanel onApplied={vi.fn()} />);
    await waitFor(() => expect(api.get).toHaveBeenCalledWith("/metamodel/nora-updates", expect.anything()));
    expect(container).toBeEmptyDOMElement();
  });

  it("previews every change of the layout before it is applied", async () => {
    answer([LAYOUT, { ...WEIGHTS, pending: false }]);
    vi.mocked(api.post).mockResolvedValue({});
    const onApplied = vi.fn();
    const user = userEvent.setup();
    render(<NoraUpdatesPanel onApplied={onApplied} />);
    await user.click(await screen.findByRole("button", { name: "Review" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Data Object (Hidden)");
    expect(dialog).toHaveTextContent("Data Information · Usage & Rules");
    expect(dialog).toHaveTextContent("1 field moves: Retention (NORA Alignment → Usage & Rules)");
    expect(dialog).toHaveTextContent("PII Flag → Personal data");
    expect(dialog).toHaveTextContent("Your own fields stay where they are: Local Note.");
    expect(dialog).toHaveTextContent("some cards hold a value only there: Old flag.");
    expect(api.post).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(onApplied).toHaveBeenCalledTimes(1));
    expect(api.post).toHaveBeenCalledWith("/metamodel/nora-updates/layout/apply", {
      digest: "d1",
    });
  });

  it("shows what the weights do to the scores, and why an apply was refused", async () => {
    answer([WEIGHTS]);
    vi.mocked(api.post).mockRejectedValue(new Error("Review it again"));
    const onApplied = vi.fn();
    const user = userEvent.setup();
    render(<NoraUpdatesPanel onApplied={onApplied} />);
    await user.click(await screen.findByRole("button", { name: "Review" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Capital Cost: 20 → 1");
    expect(dialog).toHaveTextContent("average 32.8% → 26.5% (4 cards, 1 up, 2 down)");
    await user.click(within(dialog).getByRole("button", { name: "Apply" }));
    expect(await within(dialog).findByText("Review it again")).toBeInTheDocument();
    expect(onApplied).not.toHaveBeenCalled();
  });

  it("previews section renames in both languages, and the names that stay", async () => {
    answer([
      {
        update: "names",
        version: 1,
        pending: true,
        digest: "d3",
        types: [
          type({
            label: "Application",
            sections: ["Portfolio Assessment", "Resilience & Recovery"],
            moved: [{ field: "Recovery Tier", from: "Assessment", to: "Resilience & Recovery" }],
            section_names: [
              {
                old: "Assessment",
                new: "Portfolio Assessment",
                old_ar: "تقييم",
                new_ar: "تقييم محفظة التطبيقات",
              },
            ],
            kept_sections: ["Money matters"],
          }),
          type({
            label: "License",
            section_names: [
              {
                old: "License Details",
                new: "License Details",
                old_ar: null,
                new_ar: "تفاصيل الترخيص",
              },
            ],
          }),
        ],
      },
    ]);
    const user = userEvent.setup();
    render(<NoraUpdatesPanel onApplied={vi.fn()} />);
    expect(await screen.findByText(/Renames sections of 2 card types/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Review" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Section names: Assessment → Portfolio Assessment");
    expect(dialog).toHaveTextContent(
      "Arabic section names: \u2068تقييم\u2069 → \u2068تقييم محفظة التطبيقات\u2069",
    );
    expect(dialog).toHaveTextContent("Recovery Tier (Assessment → Resilience & Recovery)");
    expect(dialog).toHaveTextContent("already use the new name: Money matters.");
    // Only the Arabic name of this one changes, so no English line claims a rename.
    expect(dialog).toHaveTextContent("Arabic section names: \u2068–\u2069 → \u2068تفاصيل الترخيص\u2069");
    expect(dialog).not.toHaveTextContent("License Details → License Details");
  });

  it("says when the updates could not be read", async () => {
    vi.mocked(api.get).mockRejectedValue(new Error("no"));
    render(<NoraUpdatesPanel onApplied={vi.fn()} />);
    expect(await screen.findByText(/could not be loaded/)).toBeInTheDocument();
  });
});
