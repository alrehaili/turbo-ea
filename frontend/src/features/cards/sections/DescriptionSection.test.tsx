import { useState } from "react";
import { Accordion, AccordionDetails, AccordionSummary } from "@mui/material";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn(), upload: vi.fn() },
  ApiError: class extends Error {},
}));

import i18n from "@/i18n";
import { brand } from "@/theme/tokens";
import type { Card, FieldDef } from "@/types";
import DescriptionSection from "./DescriptionSection";

const progress: FieldDef = { key: "progress", label: "Progress", type: "percentage" };
const card = {
  id: "card-1",
  type: "Initiative",
  name: "Test",
  description: "Some text",
  attributes: { progress: 40 },
} as unknown as Card;

function renderSection(props: { extraFields: FieldDef[]; card?: Card; calculatedFieldKeys?: string[]; onSave?: () => Promise<void> }) {
  return render(
    <DescriptionSection
      card={props.card ?? card}
      onSave={props.onSave ?? (async () => {})}
      extraFields={props.extraFields}
      calculatedFieldKeys={props.calculatedFieldKeys}
    />,
  );
}

function enterEdit() {
  // The pencil is the last icon button in the summary row; the fields' help
  // icons are buttons too, so they are left out.
  const buttons = screen
    .getAllByRole("button")
    .filter((b) => b.dataset.testid !== "help-tip");
  fireEvent.click(buttons[buttons.length - 1]);
}

describe("DescriptionSection without a description", () => {
  it.each([
    [true, "No description yet. Say what this card is and what it is used for."],
    [false, "No description provided."],
  ])("guides an editor and only informs a reader (canEdit: %s)", (canEdit, text) => {
    render(
      <DescriptionSection
        card={{ ...card, description: "" } as Card}
        onSave={async () => {}}
        canEdit={canEdit}
      />,
    );
    expect(screen.getByText(text)).toBeInTheDocument();
  });
});

describe("DescriptionSection — calculated fields in the __description section", () => {
  it("locks a calculated percentage field in edit mode: value + chip, no editor", () => {
    renderSection({ extraFields: [progress], calculatedFieldKeys: ["progress"] });
    enterEdit();
    expect(screen.getByRole("textbox", { name: "Description" })).toBeInTheDocument();
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
    expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(screen.getByText("calculated")).toBeInTheDocument();
    expect(screen.getByText("40%")).toBeInTheDocument();
  });

  it("locks a readonly field with the auto chip", () => {
    renderSection({ extraFields: [{ ...progress, readonly: true }] });
    enterEdit();
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
    expect(screen.getByText("auto")).toBeInTheDocument();
  });

  it("still offers the slider for a plain percentage field", () => {
    renderSection({ extraFields: [progress] });
    enterEdit();
    expect(screen.getByRole("slider")).toHaveAttribute("aria-valuenow", "40");
    expect(screen.getByRole("spinbutton")).toHaveValue(40);
  });

  it("shows the calculated chip beside the label in read mode", () => {
    renderSection({ extraFields: [progress], calculatedFieldKeys: ["progress"] });
    expect(screen.getByText("Progress")).toBeInTheDocument();
    expect(screen.getByText("calculated")).toBeInTheDocument();
  });

  it("does not block saving on an empty required field a calculation owns", async () => {
    const onSave = vi.fn(async () => {});
    render(
      <DescriptionSection
        card={{ ...card, attributes: {} } as unknown as Card}
        onSave={onSave}
        extraFields={[{ ...progress, required: true }]}
        calculatedFieldKeys={["progress"]}
      />,
    );
    enterEdit();
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeEnabled();
    fireEvent.click(save);
    expect(onSave).toHaveBeenCalledTimes(1);
  });
});

describe("DescriptionSection — a field of an inactive or unlicensed extension", () => {
  const extField: FieldDef = {
    key: "progress",
    label: "Progress",
    type: "percentage",
    ext: "sample-ext",
    ext_locked: true,
  };

  it("locks it in edit mode: value + read-only chip, no editor", () => {
    renderSection({ extraFields: [extField] });
    enterEdit();
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
    expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(screen.getByText("40%")).toBeInTheDocument();
    expect(screen.getByText("read-only")).toBeInTheDocument();
    expect(screen.queryByText("auto")).not.toBeInTheDocument();
    expect(screen.queryByText("calculated")).not.toBeInTheDocument();
  });

  it("does not block saving when it is required and empty, and saves the rest", async () => {
    const onSave = vi.fn(async () => {});
    render(
      <DescriptionSection
        card={{ ...card, attributes: {} } as unknown as Card}
        onSave={onSave}
        extraFields={[{ ...extField, required: true }]}
      />,
    );
    enterEdit();
    expect(screen.queryByText("read-only")).toBeInTheDocument();
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeEnabled();
    fireEvent.click(save);
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0]).toEqual({ description: "Some text", attributes: {} });
  });
});

describe("DescriptionSection — links in the description", () => {
  it("renders a pasted address as a link that opens in a new tab", () => {
    render(
      <DescriptionSection
        card={{ ...card, description: "Runbook: https://wiki.example.com/erp." } as Card}
        onSave={async () => {}}
        extraFields={[]}
      />,
    );
    const link = screen.getByRole("link", { name: "https://wiki.example.com/erp" });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noreferrer"));
    // The full stop after the address stays text.
    expect(screen.getByText(/Runbook:/)).toHaveTextContent("Runbook: https://wiki.example.com/erp.");
  });
});

it("renders imported HTML descriptions safely with formatting and links", () => {
  const { container } = render(
    <DescriptionSection
      card={{ ...card, description: '<p><strong>Imported description</strong></p><p>See https://example.com</p><img src="x" onerror="alert(1)"><script>alert(1)</script>' } as Card}
      onSave={async () => {}}
    />,
  );
  expect(screen.getByText("Imported description").tagName).toBe("STRONG");
  expect(screen.getByRole("link", { name: "https://example.com" })).toHaveAttribute("rel", "noopener noreferrer");
  expect(container.querySelector("script")).toBeNull();
  expect(container.querySelector("[onerror]")).toBeNull();
  expect(container.textContent).not.toContain("<p>");
});

describe("DescriptionSection — data-quality jump", () => {
  it("carries its jump anchor and opens on a jump request", () => {
    const { container, rerender } = render(
      <DescriptionSection card={card} onSave={async () => {}} initialExpanded={false} />,
    );
    const root = container.querySelector(".MuiAccordion-root")!;
    const summary = container.querySelector(".MuiAccordionSummary-root")!;
    expect(root.id).toBe("card-section-description");
    expect(summary.getAttribute("aria-expanded")).toBe("false");

    rerender(
      <DescriptionSection card={card} onSave={async () => {}} initialExpanded={false} expandOn={1} />,
    );
    expect(summary.getAttribute("aria-expanded")).toBe("true");
  });
});

describe("DescriptionSection — a jump opens it in edit mode", () => {
  const owner: FieldDef = { key: "owner", label: "Owner", type: "text" };
  const withOwner = { ...card, attributes: { progress: 40, owner: "Ann" } } as unknown as Card;
  const request = (fieldKey?: string, nonce = 1) => ({
    anchor: "card-section-description",
    nonce,
    fieldKey,
  });

  it("enters edit mode on a description jump with the description focused", () => {
    const { rerender } = render(<DescriptionSection card={card} onSave={async () => {}} />);
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    rerender(<DescriptionSection card={card} onSave={async () => {}} editOn={request()} />);
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
    const textarea = screen.getByRole("textbox", { name: "Description" });
    expect(textarea.tagName).toBe("TEXTAREA");
    expect(textarea).toHaveValue("Some text");
    expect(document.activeElement).toBe(textarea);
  });

  it("focuses the __description field a field jump names", () => {
    const { container } = render(
      <DescriptionSection
        card={withOwner}
        onSave={async () => {}}
        extraFields={[progress, owner]}
        editOn={request("owner")}
      />,
    );
    const input = container.querySelector('[data-field-key="owner"] input');
    expect(input).toHaveValue("Ann");
    expect(document.activeElement).toBe(input);
    expect(document.activeElement).not.toBe(screen.getByRole("textbox", { name: "Description" }));
  });

  it("stays read-only on a jump without edit rights", () => {
    render(
      <DescriptionSection card={card} onSave={async () => {}} canEdit={false} editOn={request()} />,
    );
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("acts once per jump: after Cancel the same jump does not reopen it", () => {
    const jump = request();
    const { rerender } = render(<DescriptionSection card={card} onSave={async () => {}} editOn={jump} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    rerender(<DescriptionSection card={card} onSave={async () => {}} editOn={jump} />);
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    rerender(<DescriptionSection card={card} onSave={async () => {}} editOn={request(undefined, 2)} />);
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
  });
});

describe('AccordionSummary component="div" (the card sections rely on it)', () => {
  function Plain() {
    const [open, setOpen] = useState(false);
    return (
      <Accordion expanded={open} onChange={(_, v) => setOpen(v)}>
        <AccordionSummary component="div">Header</AccordionSummary>
        <AccordionDetails>Body</AccordionDetails>
      </Accordion>
    );
  }

  it("renders a focusable div[role=button] that still toggles on click, Enter and Space", () => {
    const { container } = render(<Plain />);
    const summary = container.querySelector(".MuiAccordionSummary-root")!;
    expect(summary.tagName).toBe("DIV");
    expect(summary).toHaveAttribute("role", "button");
    expect(summary).toHaveAttribute("tabindex", "0");
    expect(summary).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(summary);
    expect(summary).toHaveAttribute("aria-expanded", "true");

    fireEvent.keyDown(summary, { key: "Enter" });
    expect(summary).toHaveAttribute("aria-expanded", "false");

    fireEvent.keyDown(summary, { key: " " });
    fireEvent.keyUp(summary, { key: " " });
    expect(summary).toHaveAttribute("aria-expanded", "true");
  });
});

describe("DescriptionSection — the header is not a button inside a button", () => {
  it("draws the AI-suggest button in the brand colour", () => {
    render(<DescriptionSection card={card} onSave={async () => {}} onAiSuggest={() => {}} />);
    expect(screen.getByTestId("ai-suggest-button")).toHaveStyle({ color: brand.primary });
  });

  it("renders its summary as a div[role=button] around the AI and edit buttons", () => {
    const { container } = render(
      <DescriptionSection card={card} onSave={async () => {}} onAiSuggest={() => {}} />,
    );
    const summary = container.querySelector(".MuiAccordionSummary-root")!;
    expect(summary.tagName).toBe("DIV");
    expect(summary).toHaveAttribute("role", "button");
    expect(summary.querySelectorAll("button")).toHaveLength(2);
    expect(container.querySelectorAll("button button")).toHaveLength(0);

    expect(summary).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(summary);
    expect(summary).toHaveAttribute("aria-expanded", "false");
  });
});

describe("DescriptionSection — field help in read mode", () => {
  it("shows an info icon beside a field with help, in both layouts", () => {
    renderSection({
      card: { ...card, attributes: { progress: 40, notes: "n", plain: "p" } } as unknown as Card,
      extraFields: [
        { ...progress, help: "Share of scope delivered" },
        { key: "notes", label: "Notes", type: "multiline_text", help: "Free notes" },
        { key: "plain", label: "Plain", type: "text" },
      ],
    });
    expect(screen.getByRole("button", { name: "Share of scope delivered" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Free notes" })).toBeInTheDocument();
    expect(screen.getAllByTestId("help-tip")).toHaveLength(2);
  });

  it("keeps the icon on a locked field while editing", () => {
    renderSection({
      extraFields: [{ ...progress, help: "Share of scope delivered" }],
      calculatedFieldKeys: ["progress"],
    });
    enterEdit();
    expect(screen.getByRole("textbox", { name: "Description" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Share of scope delivered" })).toBeInTheDocument();
  });
});

describe("DescriptionSection — optional fields (UX-04)", () => {
  const extraFields: FieldDef[] = [
    progress,
    { key: "notes", label: "Notes", type: "multiline_text" },
    { key: "owner", label: "Owner", type: "text", required: true },
    { key: "budget", label: "Budget", type: "cost" },
  ];
  const show = (canViewCosts: boolean) =>
    render(
      <DescriptionSection
        card={{ ...card, attributes: { progress: 0 } } as unknown as Card}
        onSave={async () => {}}
        extraFields={extraFields}
        canViewCosts={canViewCosts}
      />,
    );

  it("folds the empty optional ones, and shows them on request", () => {
    show(true);
    expect(screen.getByText("Progress")).toBeInTheDocument();
    expect(screen.getByText("Owner")).toBeInTheDocument();
    expect(screen.queryByText("Notes")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show optional fields (2): Description" }));
    expect(screen.getByText("Notes")).toBeInTheDocument();
    expect(screen.getByText("Budget")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Hide optional fields: Description" }));
    expect(screen.queryByText("Notes")).not.toBeInTheDocument();
  });

  it("marks a cost the reader may not see as restricted, not as empty", () => {
    show(false);
    expect(screen.getByText("Budget")).toBeInTheDocument();
    expect(screen.getByText("lock")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Show optional field \(1\)/ })).toBeInTheDocument();
  });

  it("keeps every field in the form", () => {
    const { container } = show(true);
    fireEvent.click(screen.getByRole("button", { name: "Edit Description" }));
    expect(
      Array.from(container.querySelectorAll("[data-field-key]")).map((el) =>
        el.getAttribute("data-field-key"),
      ),
    ).toEqual(["progress", "notes", "owner", "budget"]);
  });
});

describe("DescriptionSection — required extra fields (#1451)", () => {
  const owner: FieldDef = { key: "owner", label: "Owner", type: "text", required: true };
  const contact: FieldDef = { key: "contact", label: "Contact", type: "text", required: true };

  function renderEditing(attributes: Record<string, unknown>) {
    const onSave = vi.fn(async (_u: Record<string, unknown>) => {});
    const utils = render(
      <DescriptionSection
        card={{ ...card, attributes } as unknown as Card}
        onSave={onSave}
        extraFields={[owner, contact]}
      />,
    );
    enterEdit();
    const input = (key: string) =>
      utils.container.querySelector(`[data-field-key="${key}"] input`) as HTMLInputElement;
    return { onSave, input };
  }

  it("saves one filled required field while another stays empty, with a hint on it", () => {
    const { onSave, input } = renderEditing({});
    fireEvent.change(input("owner"), { target: { value: "Jane" } });
    expect(screen.queryByTestId("field-hint-owner")).toBeNull();
    expect(screen.getByTestId("field-hint-contact")).toHaveTextContent(
      i18n.t("validation:requiredStillEmpty"),
    );
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeEnabled();
    fireEvent.click(save);
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0]).toEqual({
      description: "Some text",
      attributes: { owner: "Jane" },
    });
  });

  it("blocks Save when a required field that had a value is emptied", () => {
    const { onSave, input } = renderEditing({ owner: "Jane" });
    fireEvent.change(input("owner"), { target: { value: "" } });
    expect(screen.getByText(i18n.t("validation:requiredCleared"))).toBeInTheDocument();
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    fireEvent.click(save);
    expect(onSave).not.toHaveBeenCalled();
  });
});

describe("DescriptionSection — one description in any language (GD-50)", () => {
  const ARABIC = "نظام Payroll الجديد";

  it.each(["en", "ar"])("shows the same text in the %s interface", async (language) => {
    await i18n.changeLanguage(language);
    try {
      render(<DescriptionSection card={{ ...card, description: ARABIC }} onSave={async () => {}} />);
      expect(screen.getByText(ARABIC)).toHaveAttribute("dir", "auto");
    } finally {
      await i18n.changeLanguage("en");
    }
  });

  it("offers one text box, which follows its text, and saves only the description", async () => {
    const onSave = vi.fn(async () => {});
    render(<DescriptionSection card={{ ...card, description: "" }} onSave={onSave} />);
    enterEdit();
    const boxes = screen.getAllByRole("textbox");
    expect(boxes).toHaveLength(1);
    expect(boxes[0]).not.toHaveAttribute("dir");
    fireEvent.change(boxes[0], { target: { value: ARABIC } });
    expect(boxes[0]).toHaveAttribute("dir", "auto");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledWith({ description: ARABIC }));
  });

  it("reports unsaved changes only once the text differs from the card", () => {
    const onDirtyChange = vi.fn();
    const empty = { ...card, description: undefined } as unknown as Card;
    render(<DescriptionSection card={empty} onSave={async () => {}} onDirtyChange={onDirtyChange} />);
    enterEdit();
    expect(screen.getByRole("textbox")).toHaveValue("");
    expect(onDirtyChange).not.toHaveBeenCalledWith(true);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: ARABIC } });
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "" } });
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it("takes a description that changed elsewhere, but never over a draft", () => {
    const section = (description: string) => (
      <DescriptionSection card={{ ...card, description }} onSave={async () => {}} />
    );
    const { rerender } = render(section("First"));
    rerender(section("Second"));
    expect(screen.getByText("Second")).toBeInTheDocument();
    enterEdit();
    expect(screen.getByRole("textbox")).toHaveValue("Second");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Draft" } });
    rerender(section("Third"));
    expect(screen.getByRole("textbox")).toHaveValue("Draft");
  });
});
