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
    await userEvent.clear(screen.getByLabelText("Relationship verb"));
    await userEvent.type(screen.getByLabelText("Relationship verb"), "signs");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onApply).toHaveBeenCalledWith([{ op: "concept_relationship.update", id: "r", name: "signs" }]);
    expect(onClose).toHaveBeenCalledOnce();
  });
  it("prefills a selected source and previews both directions before creating", async () => {
    const onApply = vi.fn().mockResolvedValue(true);
    render(<ConceptRelationshipDialog content={content} initialSource="entity:a" existing={null} onClose={vi.fn()} onApply={onApply} />);
    expect(screen.getByRole("combobox", { name: "From" })).toHaveTextContent("Supplier");
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
    await userEvent.click(screen.getByRole("combobox", { name: "To" }));
    await userEvent.click(screen.getByRole("option", { name: "Contract" }));
    await userEvent.type(screen.getByLabelText("Relationship verb"), "signs");
    await userEvent.type(screen.getByLabelText("Reverse relationship verb (optional)"), "signed by");
    expect(screen.getByTestId("concept-relationship-preview")).toHaveTextContent("Supplier → signs → Contract");
    expect(screen.getByText("Contract → signed by → Supplier")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onApply).toHaveBeenCalledWith([expect.objectContaining({ op: "concept_relationship.create", source_entity_id: "a", target_entity_id: "b", name: "signs", reverse_name: "signed by" })]);
  });

  it("uses existing endpoints when editing and ignores unavailable initial selections", () => {
    const { unmount } = render(<ConceptRelationshipDialog content={content} initialSource="entity:b" existing={existing} onClose={vi.fn()} onApply={vi.fn()} />);
    expect(screen.getByRole("combobox", { name: "From" })).toHaveTextContent("Supplier");
    unmount();
    render(<ConceptRelationshipDialog content={content} initialSource="entity:missing" existing={null} onClose={vi.fn()} onApply={vi.fn()} />);
    expect(screen.getByTestId("concept-relationship-preview")).toHaveTextContent("Choose source");
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
  });

  it("prefills business context endpoints and uses an undirected preview without introducing cardinality", async () => {
    const withContext = { ...content, context_refs: [{ id: "ctx", card_id: "card", role: "context", ordinal: 0, card: { id: "card", name: "Procurement", type: "Organization", status: "ACTIVE" } }] } as DmContent;
    render(<ConceptRelationshipDialog content={withContext} initialSource="context:ctx" existing={null} onClose={vi.fn()} onApply={vi.fn()} />);
    expect(screen.getByRole("combobox", { name: "From" })).toHaveTextContent("Procurement");
    await userEvent.click(screen.getByRole("combobox", { name: "To" }));
    await userEvent.click(screen.getByRole("option", { name: "Contract" }));
    await userEvent.type(screen.getByLabelText("Relationship verb"), "uses");
    await userEvent.click(screen.getByRole("checkbox", { name: "Directed relationship" }));
    expect(screen.getByTestId("concept-relationship-preview")).toHaveTextContent("Procurement ↔ uses ↔ Contract");
    expect(screen.queryByRole("combobox", { name: "Source cardinality" })).not.toBeInTheDocument();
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
    await userEvent.type(screen.getByLabelText("Relationship verb"), " changed");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onClose).not.toHaveBeenCalled();
  });
});
