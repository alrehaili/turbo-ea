import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import "@/i18n";
vi.mock("@xyflow/react", () => ({ Handle: () => null, Position: { Top: "top" } }));
import { ConceptNode } from "./ConceptualNodes";
import { CONCEPT_HEIGHT } from "./conceptualProjection";
const props = (definition: string | null, linked = true) => ({ data: { entityId: "e", name: "Supplier", definition, card: linked ? { id: "c", name: "Inventory supplier", type: "DataObject" } : null, unplaced: false }, selected: false }) as ComponentProps<typeof ConceptNode>;
describe("concept card previews", () => {
  it("shows the model definition and keeps a smaller inventory badge within the projection size", () => {
    render(<ConceptNode {...props("An organization supplying goods and services.")} />);
    expect(screen.getByText("An organization supplying goods and services.")).toBeInTheDocument();
    expect(screen.getByText("From the inventory")).toBeInTheDocument();
    expect(screen.getByTestId("concept-e")).toHaveStyle({ height: `${CONCEPT_HEIGHT}px` });
    expect(screen.getByText("An organization supplying goods and services.")).toHaveStyle({ WebkitLineClamp: "2" });
  });
  it("keeps draft concepts and missing definitions explicit", () => {
    render(<ConceptNode {...props("  ", false)} />);
    expect(screen.getByText("No definition yet")).toBeInTheDocument();
    expect(screen.getByTestId("concept-e")).toHaveStyle({ borderStyle: "dashed" });
  });
});
