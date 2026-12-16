import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { DmConceptRelationship, DmContent } from "@/types";
import ConceptRelationshipDialog from "./ConceptRelationshipDialog";

vi.mock("@/hooks/useMetamodel", () => ({ useMetamodel: () => ({ relationTypes: [] }) }));
vi.mock("@/hooks/useApiQuery", () => ({ useApiQuery: () => ({ data: { eligible_relation_types: [] } }) }));

const content = {
  entities: [
    { id: "a", name: "Supplier" },
    { id: "b", name: "Contract" },
  ],
  context_refs: [],
} as unknown as DmContent;
const existing = {
  id: "r",
  name: "is party to",
  source_entity_id: "a",
  target_entity_id: "b",
  source_context_id: null,
  target_context_id: null,
  reverse_name: null,
  definition: null,
  directed: true,
  origin: "manual",
  source_cardinality: null,
  target_cardinality: null,
} as DmConceptRelationship;

describe("conceptual relationship dialog", () => {
  it("shows Not stated and sends only an edited name, with no database-key controls", async () => {
    const onApply = vi.fn().mockResolvedValue(true),
      onClose = vi.fn();
    render(<ConceptRelationshipDialog content={content} existing={existing} onClose={onClose} onApply={onApply} />);
    expect(screen.getAllByText("Not stated").length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(/foreign key/i)).not.toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText("Name"));
    await userEvent.type(screen.getByLabelText("Name"), "signs");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onApply).toHaveBeenCalledWith([{ op: "concept_relationship.update", id: "r", name: "signs" }]);
    expect(onClose).toHaveBeenCalledOnce();
  });
  it("keeps a rejected edit open and locks inventory endpoints", async () => {
    const onApply = vi.fn().mockResolvedValue(false),
      onClose = vi.fn();
    render(
      <ConceptRelationshipDialog
        content={content}
        existing={{ ...existing, origin: "inventory" }}
        onClose={onClose}
        onApply={onApply}
      />,
    );
    expect(screen.getByRole("combobox", { name: "From" })).toHaveAttribute("aria-disabled", "true");
    await userEvent.type(screen.getByLabelText("Name"), " changed");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onClose).not.toHaveBeenCalled();
  });
});
