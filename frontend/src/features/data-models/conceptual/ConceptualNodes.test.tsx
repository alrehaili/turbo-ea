import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import "@/i18n";
vi.mock("@/hooks/useMetamodel", () => ({ useMetamodel: () => ({ types: [], relationTypes: [] }) }));
vi.mock("@xyflow/react", () => ({ Handle: () => null, Position: { Top: "top" } }));
import { ConceptNode, ContextNode } from "./ConceptualNodes";
import { CONCEPT_HEIGHT } from "./conceptualProjection";
const props = (definition: string | null, linked = true) => ({ data: { entityId: "e", name: "Supplier", definition, card: linked ? { id: "c", name: "Inventory supplier", type: "DataObject" } : null, unplaced: false }, selected: false }) as ComponentProps<typeof ConceptNode>;
describe("concept card previews", () => {
  it("labels concept and context endpoints without changing card dimensions", () => {
    // A draft concept: its hidden status text has no "From" in it to satisfy the check below.
    const source = props("A supplier", false);
    render(<ConceptNode {...source} data={{ ...source.data, connectionRole: "source" }} />);
    expect(screen.getByTestId("concept-e")).toHaveTextContent("From");
    expect(screen.getByTestId("concept-e")).toHaveStyle({ height: `${CONCEPT_HEIGHT}px` });
    const context = { data: { contextId: "c", cardId: "card", name: "Procurement", type: null, role: "context", missing: false, unplaced: false, connectionRole: "target" }, selected: true } as ComponentProps<typeof ContextNode>;
    render(<ContextNode {...context} />);
    expect(screen.getByTestId("context-c")).toHaveTextContent("To");
  });
  it("expands definitions to three lines without an inventory footer or changing projection size", () => {
    render(<ConceptNode {...props("An organization supplying goods and services.")} />);
    expect(screen.getByText("An organization supplying goods and services.")).toBeInTheDocument();
    // No visible footer: the inventory status is there for screen readers only.
    expect(screen.getByText("From the inventory")).toHaveStyle({ position: "absolute", width: "1px", height: "1px", overflow: "hidden" });
    expect(screen.getByTestId("concept-e")).toHaveStyle({ height: `${CONCEPT_HEIGHT}px` });
    expect(screen.getByText("An organization supplying goods and services.")).toHaveStyle({ WebkitLineClamp: "3", height: "54px" });
  });
  it("keeps draft concepts and missing definitions explicit", () => {
    render(<ConceptNode {...props("  ", false)} />);
    expect(screen.getByText("No definition yet")).toBeInTheDocument();
    expect(screen.getByTestId("concept-e")).toHaveStyle({ borderStyle: "dashed" });
    // The dashed border is visual only; the draft status is also said in text.
    expect(screen.getByTestId("concept-e")).toHaveTextContent("Draft concept — not in the inventory");
    expect(screen.queryByText("From the inventory")).not.toBeInTheDocument();
  });
  it("outlines a relationship's ends like a selection, and only those", () => {
    const base = props("A supplier");
    const style = (id: string, extra: object, selected = false) => {
      render(<ConceptNode {...base} selected={selected} data={{ ...base.data, entityId: id, ...extra }} />);
      return getComputedStyle(screen.getByTestId(`concept-${id}`));
    };
    const plain = style("plain", {});
    const related = style("related", { related: true });
    const selected = style("selected", {}, true);
    expect(related.borderColor).toBe(selected.borderColor);
    expect(related.borderColor).not.toBe(plain.borderColor);
    expect(related.boxShadow).toBe(selected.boxShadow);
    expect(related.boxShadow).not.toBe(plain.boxShadow);
    expect(plain.position).toBe("relative");
  });
  it("pins the From / To badge above the card without taking clicks", () => {
    const base = props("A supplier");
    render(<ConceptNode {...base} data={{ ...base.data, connectionRole: "target" }} />);
    const badge = screen.getByText("To").closest(".MuiChip-root")!;
    expect(badge).toHaveStyle({ position: "absolute", top: "-14px", pointerEvents: "none", height: "22px" });
  });
  it("shows a trimmed definition in body text and an absent one muted", () => {
    render(<ConceptNode {...props("  A supplier  ")} />);
    const defined = screen.getByText("A supplier");
    expect(defined.textContent).toBe("A supplier");
    render(<ConceptNode {...props(null, false)} data={{ ...props(null, false).data, entityId: "none" }} />);
    const missing = screen.getByText("No definition yet");
    expect(getComputedStyle(defined).color).not.toBe(getComputedStyle(missing).color);
    expect(defined).toHaveStyle({ overflow: "hidden", lineHeight: "18px", overflowWrap: "anywhere" });
  });
  it("outlines a related or selected context card and badges it", () => {
    const ctx = (id: string, extra: object, selected = false) => {
      render(<ContextNode {...({ data: { contextId: id, cardId: "card", name: "Procurement", type: null, role: "context", missing: false, unplaced: false, ...extra }, selected } as ComponentProps<typeof ContextNode>)} />);
      return getComputedStyle(screen.getByTestId(`context-${id}`));
    };
    const plain = ctx("plain", {});
    const related = ctx("related", { related: true });
    const selected = ctx("selected", {}, true);
    expect(related.borderColor).toBe(selected.borderColor);
    expect(related.borderColor).not.toBe(plain.borderColor);
    expect(related.boxShadow).toBe(selected.boxShadow);
    expect(related.boxShadow).not.toBe(plain.boxShadow);
    expect(plain.position).toBe("relative");
    ctx("badged", { connectionRole: "source" });
    expect(screen.getByText("From").closest(".MuiChip-root")).toHaveStyle({ position: "absolute", top: "-14px", pointerEvents: "none" });
  });
});
