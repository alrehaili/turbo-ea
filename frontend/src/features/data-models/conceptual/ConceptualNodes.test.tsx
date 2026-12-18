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
    const source = props("A supplier");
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
    expect(screen.queryByText("From the inventory")).not.toBeInTheDocument();
    expect(screen.getByTestId("concept-e")).toHaveStyle({ height: `${CONCEPT_HEIGHT}px` });
    expect(screen.getByText("An organization supplying goods and services.")).toHaveStyle({ WebkitLineClamp: "3", height: "54px" });
  });
  it("keeps draft concepts and missing definitions explicit", () => {
    render(<ConceptNode {...props("  ", false)} />);
    expect(screen.getByText("No definition yet")).toBeInTheDocument();
    expect(screen.getByTestId("concept-e")).toHaveStyle({ borderStyle: "dashed" });
  });
});
