import { useState } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn(), upload: vi.fn() },
  ApiError: class extends Error {},
}));

// The vendor picker searches cards; a plain input stands in for it.
vi.mock("@/components/VendorField", () => ({
  default: ({ value }: { value: string }) => (
    <input aria-label="Vendor" data-testid="vendor-picker" defaultValue={value} />
  ),
}));

// A visible Provider type: the vendor field is the provider picker.
const metamodel = vi.hoisted(() => ({ providerHidden: false }));
vi.mock("@/hooks/useMetamodel", () => ({
  useMetamodel: () => ({
    types: [{ key: "Provider", label: "Provider", is_hidden: metamodel.providerHidden }],
    relationTypes: [],
    loading: false,
  }),
}));

vi.mock("@/hooks/useCurrency", () => ({
  useCurrency: () => ({ fmt: (n: number) => String(n), fmtShort: (n: number) => String(n), symbol: "$" }),
}));

import i18n from "@/i18n";
import type { Card, SectionDef } from "@/types";
import AttributeSection from "./AttributeSection";

const section: SectionDef & { columns?: 1 | 2 } = {
  section: "Digital",
  columns: 1,
  fields: [
    { key: "a", label: "Alpha", type: "text" },
    { key: "b", label: "Bravo", type: "text", badge: "Quick" },
    { key: "c", label: "Charlie", type: "text" },
  ],
};

const baseCard = {
  id: "card-1",
  type: "Application",
  name: "Test",
  attributes: { a: "x", b: "y", c: "z" },
} as unknown as Card;
const card = baseCard;

function renderSection() {
  return render(
    <AttributeSection section={section} card={card} onSave={async () => {}} canEdit={false} />,
  );
}

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  if (i18n.language !== "en") await i18n.changeLanguage("en");
});

describe("AttributeSection badge + filter", () => {
  it("renders a badge chip next to a badged field's label", () => {
    renderSection();
    // Both the field's chip and the filter toggle carry the text "Quick".
    expect(screen.getAllByText("Quick").length).toBeGreaterThanOrEqual(2);
    // The filter row exposes an "All" control.
    expect(screen.getByRole("button", { name: "All" })).toBeInTheDocument();
  });

  it("filtering by a badge narrows the visible fields; All restores them", () => {
    renderSection();
    expect(screen.getByText("Alpha")).toBeInTheDocument();
    expect(screen.getByText("Bravo")).toBeInTheDocument();
    expect(screen.getByText("Charlie")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Quick" }));
    expect(screen.getByText("Bravo")).toBeInTheDocument();
    expect(screen.queryByText("Alpha")).not.toBeInTheDocument();
    expect(screen.queryByText("Charlie")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(screen.getByText("Alpha")).toBeInTheDocument();
    expect(screen.getByText("Charlie")).toBeInTheDocument();
  });

  it("shows no filter row when no field carries a badge", () => {
    render(
      <AttributeSection
        section={{ section: "Plain", columns: 1, fields: [{ key: "a", label: "Alpha", type: "text" }] }}
        card={card}
        onSave={async () => {}}
        canEdit={false}
      />,
    );
    expect(screen.queryByRole("button", { name: "All" })).not.toBeInTheDocument();
  });
});

describe("AttributeSection brings the section back into view after save", () => {
  // Mimics CardDetailContent.handleUpdate → setCard: the card prop gets a NEW
  // object identity after save, re-rendering the whole card. `topRef` is the
  // simulated viewport position of the section root.
  function renderHarness(topRef: { value: number }) {
    function Harness() {
      const [c, setC] = useState(card);
      return (
        <AttributeSection
          section={section}
          card={c}
          canEdit
          onSave={async () => {
            setC((prev) => ({ ...prev }) as typeof prev);
          }}
        />
      );
    }
    const { container } = render(<Harness />);
    const root = container.querySelector(".MuiAccordion-root") as HTMLElement;
    vi.spyOn(root, "getBoundingClientRect").mockImplementation(
      () => ({ top: topRef.value }) as unknown as DOMRect,
    );
    // jsdom has no scrollIntoView; simulate a "start" snap landing the header
    // at the root's scroll-margin offset (just below the fixed app bar).
    const scrollIntoView = vi.fn(() => {
      topRef.value = 72;
    });
    (root as HTMLElement & { scrollIntoView: typeof scrollIntoView }).scrollIntoView =
      scrollIntoView;
    return { scrollIntoView };
  }

  it("snaps a tall section (top scrolled above the viewport) back into view", async () => {
    // The realistic case: the Save button of a tall edit view sits at the
    // page bottom, so at save time the section's top is far ABOVE the
    // viewport. After the edit→read content swap shrinks the section (the
    // Accordion stays expanded) and the parent's card re-render settles, the
    // (now short) section must be scrolled back into view — not left parked
    // above the viewport.
    const top = { value: -1200 };
    const { scrollIntoView } = renderHarness(top);

    // Enter edit mode (the pencil IconButton renders the "edit" ligature).
    fireEvent.click(screen.getByText("edit"));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(scrollIntoView).toHaveBeenCalledWith({ block: "start", behavior: "auto" }),
    );
    // The header lands at/near the viewport top (below the fixed app bar).
    expect(top.value).toBe(72);
  });

  it("does not yank the page when the section header is already visible", async () => {
    const top = { value: 300 }; // comfortably in view
    const { scrollIntoView } = renderHarness(top);

    fireEvent.click(screen.getByText("edit"));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    // Save settles (section back in read mode) without any scroll.
    await waitFor(() => expect(screen.queryByRole("button", { name: "Save" })).toBeNull());
    expect(scrollIntoView).not.toHaveBeenCalled();
    expect(top.value).toBe(300);
  });
});

describe("AttributeSection preserves in-progress edits across a card refresh (#843)", () => {
  // Simulates CardDetailContent: saving another section replaces the whole card
  // object (new identity), which must NOT clobber this section's unsaved draft
  // while it is being edited.
  function DirtyHarness() {
    const [c, setC] = useState(card);
    return (
      <>
        <button
          type="button"
          onClick={() =>
            // New card + new attributes identity, value of `a` changed —
            // exactly what the server returns after an unrelated save.
            setC((prev) => ({
              ...prev,
              attributes: { ...(prev.attributes || {}), a: "server-value" },
            }) as typeof prev)
          }
        >
          ext-update
        </button>
        <AttributeSection section={section} card={c} canEdit onSave={async () => {}} />
      </>
    );
  }

  it("keeps the typed draft when the card prop is replaced mid-edit", () => {
    render(<DirtyHarness />);
    fireEvent.click(screen.getByText("edit"));

    const input = screen.getByDisplayValue("x");
    fireEvent.change(input, { target: { value: "typed-draft" } });
    expect(screen.getByDisplayValue("typed-draft")).toBeInTheDocument();

    // A parent card refresh lands (e.g. another section saved).
    fireEvent.click(screen.getByText("ext-update"));

    // Draft survives — it is NOT reset to the server value.
    expect(screen.getByDisplayValue("typed-draft")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("server-value")).not.toBeInTheDocument();
  });

  it("does resync from the card prop when the section is not editing", () => {
    render(<DirtyHarness />);
    // Read mode: a card refresh must reflect the new server value.
    fireEvent.click(screen.getByText("ext-update"));
    expect(screen.getByText("server-value")).toBeInTheDocument();
  });
});

describe("AttributeSection group header translation", () => {
  const groupedSection: SectionDef & { columns?: 1 | 2 } = {
    section: "Dimensions",
    columns: 1,
    groupTranslations: { "Dimension One": { de: "Dimension Eins" } },
    fields: [{ key: "d1", label: "D1", type: "text", group: "Dimension One" }],
  };
  // A filled field, so the section is not folded into its "empty" line.
  const card = { ...baseCard, attributes: { d1: "x" } } as Card;

  it("resolves a group header via groupTranslations for a non-English locale", async () => {
    await i18n.changeLanguage("de");
    render(
      <AttributeSection section={groupedSection} card={card} onSave={async () => {}} canEdit={false} />,
    );
    expect(screen.getByText("Dimension Eins")).toBeInTheDocument();
    expect(screen.queryByText("Dimension One")).not.toBeInTheDocument();
  });

  it("falls back to the raw group name when no translation exists for the locale", () => {
    render(
      <AttributeSection section={groupedSection} card={card} onSave={async () => {}} canEdit={false} />,
    );
    // Default locale is English (no `en` entry) → raw group name.
    expect(screen.getByText("Dimension One")).toBeInTheDocument();
  });
});

describe("AttributeSection — calculated fields in edit mode", () => {
  it("renders a calculated percentage read-only with the chip, never the editor", () => {
    const progressSection: SectionDef & { columns?: 1 | 2 } = {
      section: "Delivery",
      columns: 1,
      fields: [{ key: "progress", label: "Progress", type: "percentage" }],
    };
    const initiative = {
      id: "card-2",
      type: "Initiative",
      name: "Rollout",
      attributes: { progress: 40 },
    } as unknown as Card;
    render(
      <AttributeSection
        section={progressSection}
        card={initiative}
        canEdit
        calculatedFieldKeys={["progress"]}
        onSave={async () => {}}
      />,
    );
    fireEvent.click(screen.getByText("edit"));
    expect(screen.getByText("40%")).toBeInTheDocument();
    expect(screen.getByText("calculated")).toBeInTheDocument();
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
    expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
  });
});

describe("AttributeSection — data-quality jump", () => {
  it("carries its slugged jump anchor and opens on a jump request", () => {
    const named = { ...section, section: "Digital Strategy" };
    const { container, rerender } = render(
      <AttributeSection section={named} card={card} onSave={async () => {}} initialExpanded={false} />,
    );
    const root = container.querySelector(".MuiAccordion-root")!;
    const summary = container.querySelector(".MuiAccordionSummary-root")!;
    expect(root.id).toBe("card-section-custom-digital-strategy");
    expect(summary.getAttribute("aria-expanded")).toBe("false");

    rerender(
      <AttributeSection
        section={named}
        card={card}
        onSave={async () => {}}
        initialExpanded={false}
        expandOn={1}
      />,
    );
    expect(summary.getAttribute("aria-expanded")).toBe("true");
  });
});

describe("AttributeSection — a jump opens it in edit mode", () => {
  const request = (fieldKey?: string, nonce = 1) => ({
    anchor: "card-section-custom-digital",
    nonce,
    fieldKey,
  });
  const fieldInput = (container: HTMLElement, key: string) =>
    container.querySelector(`[data-field-key="${key}"] input`) as HTMLInputElement;

  it("enters edit mode on a jump and focuses the field, after resetting the badge filter", () => {
    const { container, rerender } = render(
      <AttributeSection section={section} card={card} onSave={async () => {}} />,
    );
    // The filter hides Alpha, the field the jump is about.
    fireEvent.click(screen.getByRole("button", { name: "Quick" }));
    expect(screen.queryByText("Alpha")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();

    rerender(
      <AttributeSection section={section} card={card} onSave={async () => {}} editOn={request("a")} />,
    );
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
    const input = fieldInput(container, "a");
    expect(input).toHaveValue("x");
    expect(document.activeElement).toBe(input);
    // Every edited field carries its wrapper.
    expect(
      Array.from(container.querySelectorAll("[data-field-key]")).map((el) =>
        el.getAttribute("data-field-key"),
      ),
    ).toEqual(["a", "b", "c"]);
  });

  it("focuses the field the jump names, not the first one", () => {
    const { container } = render(
      <AttributeSection section={section} card={card} onSave={async () => {}} editOn={request("c")} />,
    );
    expect(document.activeElement).toBe(fieldInput(container, "c"));
  });

  it("enters edit mode without moving focus when the jump names no field", () => {
    (document.activeElement as HTMLElement | null)?.blur();
    render(
      <AttributeSection section={section} card={card} onSave={async () => {}} editOn={request()} />,
    );
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
    expect(document.activeElement).toBe(document.body);
  });

  it("stays read-only on a jump without edit rights", () => {
    const { container } = render(
      <AttributeSection
        section={section}
        card={card}
        onSave={async () => {}}
        canEdit={false}
        editOn={request("a")}
      />,
    );
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    expect(container.querySelector("[data-field-key]")).toBeNull();
  });

  it("acts once per jump: after Cancel the same jump does not reopen it, a new one does", () => {
    const first = request("a", 1);
    const { container, rerender } = render(
      <AttributeSection section={section} card={card} onSave={async () => {}} editOn={first} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();

    rerender(<AttributeSection section={section} card={card} onSave={async () => {}} editOn={first} />);
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();

    rerender(
      <AttributeSection section={section} card={card} onSave={async () => {}} editOn={request("b", 2)} />,
    );
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
    expect(document.activeElement).toBe(fieldInput(container, "b"));
  });

  it("wraps the vendor picker too, so a vendor slot focuses it", () => {
    const vendorSection: SectionDef & { columns?: 1 | 2 } = {
      section: "Digital",
      columns: 1,
      fields: [
        { key: "a", label: "Alpha", type: "text" },
        { key: "vendor", label: "Vendor", type: "text" },
      ],
    };
    render(
      <AttributeSection
        section={vendorSection}
        card={card}
        onSave={async () => {}}
        editOn={request("vendor")}
      />,
    );
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Vendor" }));
    expect(screen.getByTestId("vendor-picker")).toBeInTheDocument();
  });

  it("edits the vendor as plain text when no provider type is visible", () => {
    metamodel.providerHidden = true;
    try {
      const vendorSection: SectionDef & { columns?: 1 | 2 } = {
        section: "Digital",
        columns: 1,
        fields: [{ key: "vendor", label: "Vendor", type: "text" }],
      };
      render(
        <AttributeSection
          section={vendorSection}
          card={{ ...card, attributes: { vendor: "Acme" } } as Card}
          onSave={async () => {}}
          editOn={request("vendor")}
        />,
      );
      expect(screen.queryByTestId("vendor-picker")).not.toBeInTheDocument();
      expect(screen.getByRole("textbox", { name: "Vendor" })).toHaveValue("Acme");
    } finally {
      metamodel.providerHidden = false;
    }
  });
});

describe("AttributeSection — the header is not a button inside a button", () => {
  it("renders its summary as a div[role=button] around the edit button", () => {
    const { container } = render(
      <AttributeSection section={section} card={card} onSave={async () => {}} />,
    );
    const summary = container.querySelector(".MuiAccordionSummary-root")!;
    expect(summary.tagName).toBe("DIV");
    expect(summary).toHaveAttribute("role", "button");
    expect(summary.querySelectorAll("button")).toHaveLength(1);
    expect(container.querySelectorAll("button button")).toHaveLength(0);

    expect(summary).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(summary);
    expect(summary).toHaveAttribute("aria-expanded", "false");
  });
});

describe("AttributeSection read-mode help", () => {
  const helpSection: SectionDef & { columns?: 1 | 2 } = {
    section: "Help",
    columns: 1,
    fields: [
      {
        key: "a",
        label: "Alpha",
        type: "text",
        help: "What Alpha means",
        helpTranslations: { de: "Was Alpha bedeutet" },
      },
      { key: "b", label: "Bravo", type: "text" },
      { key: "calc", label: "Calc", type: "number", readonly: true, help: "Computed nightly" },
    ],
  };
  const helpCard = {
    id: "card-1",
    type: "Application",
    name: "Test",
    attributes: { a: "x", b: "y", calc: 3 },
  } as unknown as Card;

  it("shows an info icon beside a field with help, and none otherwise", () => {
    render(
      <AttributeSection section={helpSection} card={helpCard} onSave={async () => {}} canEdit={false} />,
    );
    expect(screen.getByRole("button", { name: "What Alpha means" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Computed nightly" })).toBeInTheDocument();
    expect(screen.getAllByTestId("help-tip")).toHaveLength(2);
  });

  it("prefers the localized help text", async () => {
    await i18n.changeLanguage("de");
    render(
      <AttributeSection section={helpSection} card={helpCard} onSave={async () => {}} canEdit={false} />,
    );
    expect(screen.getByRole("button", { name: "Was Alpha bedeutet" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "What Alpha means" })).not.toBeInTheDocument();
  });

  it("keeps the icon on a readonly field while the section is edited", () => {
    render(
      <AttributeSection section={helpSection} card={helpCard} onSave={async () => {}} canEdit />,
    );
    fireEvent.click(screen.getByText("edit"));
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Computed nightly" })).toBeInTheDocument();
  });
});

describe("AttributeSection layout", () => {
  const wide: SectionDef & { columns?: 1 | 2 } = {
    section: "Facts",
    columns: 1,
    fields: [
      { key: "a", label: "Alpha", type: "text" },
      { key: "hierarchyLevel", label: "Hierarchy Level", type: "number", readonly: true },
      { key: "r", label: "Rank", type: "text", required: true },
    ],
  };

  it("folds a section with nothing filled into one line that opens the editor", () => {
    render(
      <AttributeSection
        section={{ ...wide, fields: wide.fields.slice(0, 2) }}
        card={{ ...baseCard, attributes: { hierarchyLevel: 2 } } as Card}
        onSave={async () => {}}
      />,
    );
    const line = screen.getByTestId("empty-section");
    // The internal level neither counts nor shows.
    expect(line).toHaveTextContent("Nothing recorded under Facts yet.");
    expect(line).not.toHaveTextContent(/\d/);
    expect(screen.queryByText("Hierarchy Level")).not.toBeInTheDocument();
    // The line already says how to fill it in: no second control for the same.
    expect(screen.queryByRole("button", { name: /optional field/ })).not.toBeInTheDocument();
    fireEvent.click(within(line).getByRole("button", { name: /Fill in/ }));
    expect(screen.getByRole("textbox", { name: /^Alpha/ })).toBeInTheDocument();
    expect(screen.queryByRole("spinbutton", { name: /Hierarchy Level/ })).not.toBeInTheDocument();
  });

  it("shows a missing required field as a field, not as the empty line", () => {
    render(
      <AttributeSection
        section={wide}
        card={{ ...baseCard, attributes: {} } as Card}
        onSave={async () => {}}
      />,
    );
    expect(screen.queryByTestId("empty-section")).not.toBeInTheDocument();
    expect(screen.getByText("Rank")).toBeInTheDocument();
    expect(screen.getByText("Required")).toBeInTheDocument();
    expect(screen.queryByText("Alpha")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show optional field (1): Facts" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Fill in/ }));
    expect(screen.getByRole("textbox", { name: /^Alpha/ })).toBeInTheDocument();
  });

  it("offers no Fill in to a reader, and no required chip when none is missing", () => {
    render(
      <AttributeSection
        section={{ ...wide, fields: [wide.fields[0]] }}
        card={{ ...baseCard, attributes: {} } as Card}
        onSave={async () => {}}
        canEdit={false}
      />,
    );
    const line = screen.getByTestId("empty-section");
    expect(line).toHaveTextContent(/^Nothing recorded under Facts yet\.$/);
    expect(within(line).queryByRole("button")).not.toBeInTheDocument();
  });

  it("tells an editor what an optional section can hold, by example and without a warning", () => {
    const fields = ["Alpha", "Bravo", "Charlie", "Delta"].map((label) => ({
      key: label,
      label,
      type: "text" as const,
    }));
    const line = (count: number, canEdit = true) => {
      const { unmount } = render(
        <AttributeSection
          section={{ section: "Facts", fields: fields.slice(0, count) }}
          card={{ ...baseCard, attributes: {} } as Card}
          onSave={async () => {}}
          canEdit={canEdit}
        />,
      );
      const el = screen.getByTestId("empty-section");
      const shown = { text: el.querySelector("p")?.textContent, chip: el.querySelector(".MuiChip-root") };
      unmount();
      return shown;
    };
    expect(line(3)).toEqual({
      text: "Nothing recorded under Facts yet. You can add: Alpha, Bravo, and Charlie.",
      chip: null,
    });
    expect(line(4).text).toBe(
      "Nothing recorded under Facts yet. You can add, for example: Alpha, Bravo, and Charlie.",
    );
    expect(line(4, false).text).toBe("Nothing recorded under Facts yet.");
  });

  it("offers nothing to fill in where the platform fills every field", () => {
    render(
      <AttributeSection
        section={{
          section: "Facts",
          fields: [
            { key: "auto", label: "Auto", type: "text", readonly: true },
            { key: "calc", label: "Calc", type: "text" },
          ],
        }}
        calculatedFieldKeys={["calc"]}
        card={{ ...baseCard, attributes: {} } as Card}
        onSave={async () => {}}
        canEdit
      />,
    );
    const line = screen.getByTestId("empty-section");
    expect(line).toHaveTextContent(
      /^Nothing recorded under Facts yet\. These fields are filled in automatically\.$/,
    );
    expect(within(line).queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows the fields as soon as one is filled, internal ones still hidden", () => {
    render(
      <AttributeSection
        section={wide}
        card={{ ...baseCard, attributes: { a: "x", hierarchyLevel: 2 } } as Card}
        onSave={async () => {}}
      />,
    );
    expect(screen.queryByTestId("empty-section")).not.toBeInTheDocument();
    expect(screen.getByText("Alpha")).toBeInTheDocument();
    expect(screen.queryByText("Hierarchy Level")).not.toBeInTheDocument();
    expect(screen.queryByText("1/2")).not.toBeInTheDocument();
  });

  it("counts an explicit No and a 0 as recorded", () => {
    const fields = [
      { key: "b", label: "Shared", type: "boolean" as const },
      { key: "n", label: "Fee", type: "number" as const },
    ];
    for (const attributes of [{ b: false }, { n: 0 }]) {
      const { unmount } = render(
        <AttributeSection
          section={{ section: "Facts", fields }}
          card={{ ...baseCard, attributes } as Card}
          onSave={async () => {}}
          footer={<p>Below the fields</p>}
        />,
      );
      expect(screen.queryByTestId("empty-section")).not.toBeInTheDocument();
      expect(screen.getByText("Below the fields")).toBeInTheDocument();
      unmount();
    }
  });

  it("says in its closed header that nothing is recorded yet", () => {
    render(
      <AttributeSection
        section={{ ...wide, fields: [wide.fields[0]] }}
        card={{ ...baseCard, attributes: {} } as Card}
        onSave={async () => {}}
        initialExpanded={false}
      />,
    );
    expect(screen.getByText("No information yet")).toBeInTheDocument();
  });
});

/**
 * jsdom has no scrollIntoView, and a save snaps the section back into view:
 * without a stand-in the snap throws after the test has finished.
 */
function stubScrollIntoView() {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });
  afterEach(() => {
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });
}

describe("AttributeSection saves only its own fields", () => {
  stubScrollIntoView();

  it("lays its fields over the card's current attributes, not the ones it opened with", async () => {
    const onSave = vi.fn(async () => {});
    const opened = { ...baseCard, attributes: { a: "x", b: "y", c: "z", other: "old" } } as Card;
    const { rerender } = render(
      <AttributeSection section={section} card={opened} onSave={onSave} canEdit />,
    );
    fireEvent.click(screen.getByText("edit"));
    fireEvent.change(screen.getByDisplayValue("x"), { target: { value: "new-a" } });
    // Another section saved meanwhile: `other` changed on the server.
    rerender(
      <AttributeSection
        section={section}
        card={{ ...opened, attributes: { ...opened.attributes, other: "fresh" } } as Card}
        onSave={onSave}
        canEdit
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith({
      attributes: { a: "new-a", b: "y", c: "z", other: "fresh" },
    });
  });
});

describe("AttributeSection — Edit all", () => {
  function renderEditAll(props: { on?: number; off?: number; onDraftChange?: () => void }) {
    return (
      <AttributeSection
        section={section}
        card={card}
        onSave={async () => {}}
        canEdit
        initialExpanded={false}
        editAllOn={props.on}
        editAllOff={props.off}
        onDraftChange={props.onDraftChange}
      />
    );
  }

  it("opens for editing, expanded, without its own Save and Cancel", () => {
    render(renderEditAll({ on: 1 }));
    expect(screen.getByDisplayValue("x")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
  });

  it("stays closed when the session it is handed has already ended", () => {
    render(renderEditAll({ on: 2, off: 2 }));
    expect(screen.queryByDisplayValue("x")).not.toBeInTheDocument();
  });

  it("closes, dropping the draft, when the session ends", () => {
    const { rerender } = render(renderEditAll({ on: 1 }));
    fireEvent.change(screen.getByDisplayValue("x"), { target: { value: "typed" } });
    rerender(renderEditAll({ on: 1, off: 1 }));
    expect(screen.queryByDisplayValue("typed")).not.toBeInTheDocument();
    expect(screen.getByText("x")).toBeInTheDocument();
  });

  it("reports its own drafted fields and their validity, then null when it closes", () => {
    const onDraftChange = vi.fn();
    const { rerender } = render(renderEditAll({ on: 1, onDraftChange }));
    fireEvent.change(screen.getByDisplayValue("x"), { target: { value: "typed" } });
    expect(onDraftChange).toHaveBeenLastCalledWith({
      values: { a: "typed", b: "y", c: "z" },
      cleared: [],
      valid: true,
    });
    rerender(renderEditAll({ on: 1, off: 1, onDraftChange }));
    expect(onDraftChange).toHaveBeenLastCalledWith(null);
  });

  it("reports a draft with an empty required field as invalid", () => {
    const onDraftChange = vi.fn();
    render(
      <AttributeSection
        section={{ ...section, fields: [{ key: "a", label: "Alpha", type: "text", required: true }] }}
        card={card}
        onSave={async () => {}}
        canEdit
        editAllOn={1}
        onDraftChange={onDraftChange}
      />,
    );
    fireEvent.change(screen.getByDisplayValue("x"), { target: { value: "" } });
    expect(onDraftChange).toHaveBeenLastCalledWith({ values: {}, cleared: ["a"], valid: false });
  });

  it("does not open for a viewer who may not edit", () => {
    render(
      <AttributeSection section={section} card={card} onSave={async () => {}} canEdit={false} editAllOn={1} />,
    );
    expect(screen.queryByDisplayValue("x")).not.toBeInTheDocument();
  });
});

describe("AttributeSection — clearing a field", () => {
  stubScrollIntoView();

  it("removes it from the saved attributes", async () => {
    const onSave = vi.fn(async () => {});
    render(<AttributeSection section={section} card={card} onSave={onSave} canEdit />);
    fireEvent.click(screen.getByText("edit"));
    fireEvent.change(screen.getByDisplayValue("x"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ attributes: { b: "y", c: "z" } }));
  });
});

describe("AttributeSection — a field of an inactive or unlicensed extension", () => {
  const lockedSection: SectionDef & { columns?: 1 | 2 } = {
    section: "Contributed",
    columns: 1,
    fields: [
      { key: "score", label: "Score", type: "text", ext: "sample-ext", ext_locked: true },
      { key: "note", label: "Note", type: "text" },
    ],
  };
  const lockedCard = {
    id: "card-2",
    type: "Application",
    name: "Locked",
    attributes: { score: "7", note: "n" },
  } as unknown as Card;

  it("shows the value with a lock chip that explains why", async () => {
    render(
      <AttributeSection section={lockedSection} card={lockedCard} onSave={async () => {}} canEdit={false} />,
    );
    expect(screen.getByText("7")).toBeInTheDocument();
    const chips = screen.getAllByTestId("ext-locked-chip");
    expect(chips).toHaveLength(1);
    expect(chips[0]).toHaveTextContent("read-only");
    fireEvent.mouseOver(chips[0]);
    expect(
      await screen.findByText(
        "Read-only: the extension that provides this field is not active or licensed",
      ),
    ).toBeInTheDocument();
  });

  it("offers no editor for it in edit mode, and saves its stored value unchanged", async () => {
    const onSave = vi.fn(async () => {});
    const { container } = render(
      <AttributeSection section={lockedSection} card={lockedCard} onSave={onSave} canEdit />,
    );
    // jsdom has no scrollIntoView; the post-save snap calls it.
    const root = container.firstElementChild as HTMLElement & { scrollIntoView: () => void };
    root.scrollIntoView = vi.fn();
    fireEvent.click(screen.getByText("edit"));
    expect(container.querySelector('[data-field-key="score"]')).toBeNull();
    expect(container.querySelector('[data-field-key="note"] input')).not.toBeNull();
    expect(screen.getByText("7")).toBeInTheDocument();
    expect(screen.getAllByTestId("ext-locked-chip")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toEqual({ attributes: { score: "7", note: "n" } });
  });

  it("does not hold a required but empty locked field against Save", async () => {
    const requiredLocked: SectionDef & { columns?: 1 | 2 } = {
      ...lockedSection,
      fields: [{ ...lockedSection.fields[0], required: true }, lockedSection.fields[1]],
    };
    const emptyCard = { ...lockedCard, attributes: { note: "n" } } as unknown as Card;
    const onSave = vi.fn(async () => {});
    const { container } = render(
      <AttributeSection section={requiredLocked} card={emptyCard} onSave={onSave} canEdit />,
    );
    const root = container.firstElementChild as HTMLElement & { scrollIntoView: () => void };
    root.scrollIntoView = vi.fn();
    fireEvent.click(screen.getByText("edit"));
    expect(screen.queryByText(i18n.t("validation:requiredCleared"))).toBeNull();
    expect(screen.queryByText(i18n.t("validation:requiredStillEmpty"))).toBeNull();
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeEnabled();
    fireEvent.click(save);
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toEqual({ attributes: { note: "n" } });
  });
});

describe("AttributeSection — required fields (#1451)", () => {
  const requiredSection: SectionDef & { columns?: 1 | 2 } = {
    section: "Ownership",
    columns: 1,
    fields: [
      { key: "owner", label: "Owner", type: "text", required: true },
      { key: "contact", label: "Contact", type: "text", required: true },
      { key: "notes", label: "Notes", type: "text" },
    ],
  };

  function renderEditing(attributes: Record<string, unknown>) {
    const onSave = vi.fn(async (_u: Record<string, unknown>) => {});
    const utils = render(
      <AttributeSection
        section={requiredSection}
        card={{ ...card, attributes } as unknown as Card}
        onSave={onSave}
        canEdit
      />,
    );
    // jsdom has no scrollIntoView; the post-save snap calls it.
    const root = utils.container.firstElementChild as HTMLElement & { scrollIntoView: () => void };
    root.scrollIntoView = vi.fn();
    // [FORK] An all-empty section also shows its Fill in line (same icon).
    fireEvent.click(screen.getAllByText("edit")[0]);
    const input = (key: string) =>
      utils.container.querySelector(`[data-field-key="${key}"] input`) as HTMLInputElement;
    return { ...utils, onSave, input };
  }

  it("saves one filled required field while another stays empty", async () => {
    const { onSave, input } = renderEditing({});
    fireEvent.change(input("owner"), { target: { value: "Jane" } });
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeEnabled();
    fireEvent.click(save);
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toEqual({ attributes: { owner: "Jane" } });
  });

  it("lets an optional field be saved while a required one is still empty", async () => {
    const { onSave, input } = renderEditing({ owner: "Jane" });
    fireEvent.change(input("notes"), { target: { value: "n" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toEqual({ attributes: { owner: "Jane", notes: "n" } });
  });

  it("marks a still-empty required field with a hint, not an error", () => {
    renderEditing({ owner: "Jane" });
    expect(screen.getByTestId("field-hint-contact")).toHaveTextContent(
      i18n.t("validation:requiredStillEmpty"),
    );
    expect(screen.queryByTestId("field-hint-owner")).toBeNull();
    expect(screen.queryByText(i18n.t("validation:requiredCleared"))).toBeNull();
  });

  it("blocks Save when a required field that had a value is emptied", async () => {
    const { onSave, input } = renderEditing({ owner: "Jane" });
    fireEvent.change(input("owner"), { target: { value: "" } });
    expect(screen.getByText(i18n.t("validation:requiredCleared"))).toBeInTheDocument();
    expect(screen.queryByTestId("field-hint-owner")).toBeNull();
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    fireEvent.click(save);
    expect(onSave).not.toHaveBeenCalled();
    // Typing a value back clears the block.
    fireEvent.change(input("owner"), { target: { value: "Joe" } });
    expect(screen.queryByText(i18n.t("validation:requiredCleared"))).toBeNull();
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  it("neither flags nor blocks a required field that is filled", () => {
    renderEditing({ owner: "Jane", contact: "jane@example.com" });
    expect(screen.queryByTestId("field-hint-owner")).toBeNull();
    expect(screen.queryByTestId("field-hint-contact")).toBeNull();
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });
});

describe("AttributeSection — a section and its editor", () => {
  it("says a section has no fields instead of offering to fill it in", () => {
    render(
      <AttributeSection
        section={{ section: "Empty", fields: [] }}
        card={card}
        onSave={async () => {}}
        canEdit
      />,
    );
    const row = screen.getByTestId("section-without-fields");
    expect(row).toHaveTextContent("Empty");
    expect(row).toHaveTextContent("This section has no fields for this card.");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByText("0/0")).not.toBeInTheDocument();
  });

  it("says the same when the subtype hides every field", () => {
    render(
      <AttributeSection
        section={section}
        card={card}
        onSave={async () => {}}
        canEdit
        hiddenFieldKeys={new Set(["a", "b", "c"])}
      />,
    );
    expect(screen.getByTestId("section-without-fields")).toBeInTheDocument();
  });

  it("unfolds for the named pencil, starts at the first field and returns the focus", async () => {
    render(
      <AttributeSection
        section={section}
        card={card}
        onSave={async () => {}}
        canEdit
        initialExpanded={false}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Edit Digital" }));
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Alpha" })).toHaveFocus());
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Edit Digital" })).toHaveFocus());
  });
});

describe("AttributeSection — optional fields (UX-04)", () => {
  stubScrollIntoView();

  const mixed: SectionDef & { columns?: 1 | 2 } = {
    section: "Facts",
    columns: 1,
    fields: [
      { key: "a", label: "Alpha", type: "text" },
      { key: "no", label: "Shared", type: "boolean" },
      { key: "b", label: "Bravo", type: "text", group: "Extra" },
      { key: "zero", label: "Fee", type: "number" },
      { key: "r", label: "Rank", type: "text", required: true },
      { key: "c", label: "Charlie", type: "text" },
      { key: "secret", label: "Secret", type: "text" },
    ],
  };
  const partial = { ...baseCard, attributes: { no: false, zero: 0 } } as Card;
  const show = (props: Partial<Parameters<typeof AttributeSection>[0]> = {}) => (
    <AttributeSection
      section={mixed}
      card={partial}
      onSave={async () => {}}
      hiddenFieldKeys={new Set(["secret"])}
      {...props}
    />
  );
  const LABELS = ["Alpha", "Shared", "Bravo", "Fee", "Rank", "Charlie", "Secret"];
  /** The labels on screen, in document order. */
  const visible = () =>
    LABELS.map((l) => screen.queryByText(l))
      .filter((el): el is HTMLElement => el !== null)
      .sort((x, y) => (x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
      .map((el) => el.firstChild?.textContent);

  it("shows recorded and required fields, a No and a 0 included, and counts the rest", () => {
    render(show());
    expect(visible()).toEqual(["Shared", "Fee", "Rank"]);
    expect(screen.queryByText("Extra")).not.toBeInTheDocument();
    const toggle = screen.getByRole("button", { name: "Show optional fields (3): Facts" });
    expect(toggle).toHaveTextContent("Show optional fields (3)");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  it("unfolds them in their own place and folds them again, for a reader too", () => {
    render(show({ canEdit: false }));
    fireEvent.click(screen.getByRole("button", { name: /Show optional fields/ }));
    expect(visible()).toEqual(["Alpha", "Shared", "Bravo", "Fee", "Rank", "Charlie"]);
    expect(screen.getByText("Extra")).toBeInTheDocument();
    const toggle = screen.getByRole("button", { name: "Hide optional fields: Facts" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(toggle);
    expect(visible()).toEqual(["Shared", "Fee", "Rank"]);
  });

  it("offers no control when every field is recorded", () => {
    render(<AttributeSection section={section} card={card} onSave={async () => {}} />);
    expect(screen.queryByRole("button", { name: /optional field/ })).not.toBeInTheDocument();
  });

  it("still edits every applicable field, and saves nothing else", async () => {
    const onSave = vi.fn(async () => {});
    const { container } = render(show({ onSave }));
    fireEvent.click(screen.getByRole("button", { name: "Edit Facts" }));
    expect(
      Array.from(container.querySelectorAll("[data-field-key]")).map((el) =>
        el.getAttribute("data-field-key"),
      ),
    ).toEqual(["a", "no", "b", "zero", "r", "c"]);
    expect(screen.queryByRole("button", { name: /optional field/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ attributes: { no: false, zero: 0 } }));
  });

  it("says a cost is restricted, without calling it empty, optional or missing", () => {
    const costs: SectionDef = {
      section: "Cost",
      fields: [
        { key: "run", label: "Run cost", type: "cost", required: true },
        { key: "buy", label: "Purchase", type: "cost" },
      ],
    };
    const empty = { ...baseCard, attributes: {} } as Card;
    const { rerender } = render(
      show({ section: costs, card: empty, canEdit: false, canViewCosts: false }),
    );
    expect(screen.getByText("Run cost")).toBeInTheDocument();
    expect(screen.getByText("Purchase")).toBeInTheDocument();
    expect(screen.getAllByText("lock")).toHaveLength(2);
    expect(screen.queryByTestId("empty-section")).not.toBeInTheDocument();
    expect(screen.queryByText("Required")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /optional field/ })).not.toBeInTheDocument();

    rerender(show({ section: costs, card: empty, canEdit: false, canViewCosts: true }));
    expect(screen.getByText("Required")).toBeInTheDocument();
    expect(screen.queryByText("Purchase")).not.toBeInTheDocument();
  });

  it("does not claim in a closed header that a restricted section is empty or incomplete", () => {
    render(
      show({
        section: {
          section: "Cost",
          fields: [{ key: "run", label: "Run cost", type: "cost", required: true }],
        },
        card: { ...baseCard, attributes: {} } as Card,
        canViewCosts: false,
        initialExpanded: false,
      }),
    );
    expect(screen.queryByText("No information yet")).not.toBeInTheDocument();
    expect(screen.queryByText("1 required")).not.toBeInTheDocument();
  });

  it("unfolds for a jump by a reader; an editor gets the form instead", () => {
    const { rerender, unmount } = render(show({ canEdit: false }));
    rerender(show({ canEdit: false, expandOn: 1 }));
    expect(screen.getByText("Alpha")).toBeInTheDocument();
    unmount();
    render(show({ canEdit: true, expandOn: 1 }));
    expect(screen.queryByText("Alpha")).not.toBeInTheDocument();
  });

  it("gives a second column the room when the first has nothing to show", () => {
    const twoColumns: SectionDef & { columns?: 1 | 2 } = {
      section: "Facts",
      columns: 2,
      fields: [
        { key: "a", label: "Alpha", type: "text", column: 0 },
        { key: "zero", label: "Fee", type: "number", column: 1 },
      ],
    };
    render(show({ section: twoColumns }));
    expect(visible()).toEqual(["Fee"]);
    fireEvent.click(screen.getByRole("button", { name: /Show optional field/ }));
    expect(visible()).toEqual(["Alpha", "Fee"]);
  });

  it("reads in Arabic", async () => {
    await i18n.changeLanguage("ar");
    render(show());
    fireEvent.click(screen.getByRole("button", { name: "إظهار الحقول الاختيارية (3): Facts" }));
    expect(screen.getByRole("button", { name: "إخفاء الحقول الاختيارية: Facts" })).toBeInTheDocument();
  });
});

describe("AttributeSection — the limits of a number", () => {
  stubScrollIntoView();

  const users: SectionDef = {
    section: "Access",
    fields: [{ key: "numberOfUsers", label: "Number of Users", type: "number", min: 0, integer: true }],
  };

  it("says what is wrong and does not save it; 0 is saved", async () => {
    const onSave = vi.fn(async () => {});
    render(
      <AttributeSection
        section={users}
        card={{ ...baseCard, attributes: { numberOfUsers: 5 } } as Card}
        onSave={onSave}
        canEdit
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Edit Access" }));
    const input = screen.getByRole("spinbutton");
    const save = () => screen.getByRole("button", { name: "Save" });
    fireEvent.change(input, { target: { value: "-1" } });
    expect(screen.getByText("Enter 0 or more")).toBeInTheDocument();
    expect(save()).toBeDisabled();
    fireEvent.change(input, { target: { value: "2.5" } });
    expect(screen.getByText("Enter a whole number")).toBeInTheDocument();
    fireEvent.change(input, { target: { value: "0" } });
    expect(save()).toBeEnabled();
    fireEvent.click(save());
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ attributes: { numberOfUsers: 0 } }));
  });
});
