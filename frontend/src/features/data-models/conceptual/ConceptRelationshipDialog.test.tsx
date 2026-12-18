import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { DmConceptRelationship, DmContent } from "@/types";
import ConceptRelationshipDialog from "./ConceptRelationshipDialog";

const catalogue = vi.hoisted(() => ({ types: [] as { key: string; label: string; source_type_key: string; target_type_key: string }[], eligible: [] as string[] }));
vi.mock("@/hooks/useMetamodel", () => ({ useMetamodel: () => ({ relationTypes: catalogue.types, loading: false }) }));
vi.mock("@/hooks/useApiQuery", () => ({ useApiQuery: () => ({ data: { eligible_relation_types: catalogue.eligible, concept_types: ["DataObject"] } }) }));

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

beforeEach(() => { catalogue.types = []; catalogue.eligible = []; });
describe("conceptual relationship dialog", () => {
  it("shows compatible types by ordered endpoints and reports stale mappings inline", async () => {
    catalogue.types = [
      { key: "one", label: "uses data", source_type_key: "Application", target_type_key: "DataObject" },
      { key: "two", label: "owns data", source_type_key: "Application", target_type_key: "DataObject" },
      { key: "wrong", label: "reverse type", source_type_key: "DataObject", target_type_key: "Application" },
    ];
    catalogue.eligible = ["one", "two", "wrong"];
    const linked = { ...content, traces: [{ entity_id: "a", card_id: "app", mapping_kind: "realizes_concept", card: { type: "Application" } }, { entity_id: "b", card_id: "data", mapping_kind: "realizes_concept", card: { type: "DataObject" } }] } as unknown as DmContent;
    const onApply = vi.fn();
    render(<ConceptRelationshipDialog content={linked} initialSource="entity:a" initialTarget="entity:b" existing={null} onClose={vi.fn()} onApply={onApply} />);
    await userEvent.type(screen.getByLabelText("Relationship verb"), "uses");
    await userEvent.click(screen.getByRole("button", { name: "Additional details" }));
    await userEvent.click(screen.getByRole("combobox", { name: "Inventory relation type" }));
    expect(screen.getByRole("option", { name: "uses data" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "owns data" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "reverse type" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("option", { name: "uses data" }));
    await userEvent.click(screen.getByRole("combobox", { name: "From" }));
    await userEvent.click(screen.getByRole("option", { name: "Contract" }));
    expect(screen.getByText(/This mapping does not match/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Use model-local relationship" }));
    expect(screen.getByRole("button", { name: "Apply" })).toBeEnabled();
    expect(onApply).not.toHaveBeenCalled();
  });

  it("validates required wording and lengths inline and summarizes optional values", async () => {
    render(<ConceptRelationshipDialog content={content} existing={null} initialSource="entity:a" initialTarget="entity:b" onClose={vi.fn()} onApply={vi.fn()} />);
    await userEvent.click(screen.getByLabelText("Relationship verb"));
    await userEvent.tab();
    expect(screen.getByText("Enter a relationship verb.")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Relationship verb"), "x".repeat(201));
    expect(screen.getByText("Use 200 characters or fewer.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
    await userEvent.clear(screen.getByLabelText("Relationship verb"));
    await userEvent.type(screen.getByLabelText("Relationship verb"), "signs");
    await userEvent.click(screen.getByRole("button", { name: "Additional details" }));
    await userEvent.type(screen.getByLabelText("Reverse relationship verb (optional)"), "signed by");
    await userEvent.type(screen.getByLabelText("Definition"), "An agreement");
    await userEvent.click(screen.getByRole("button", { name: "Additional details" }));
    expect(screen.getByText(/Reverse wording set · Definition set/)).toBeInTheDocument();
  });

  it("preserves an unchanged legacy mapping when only wording changes", async () => {
    const onApply = vi.fn().mockResolvedValue(true);
    render(<ConceptRelationshipDialog content={content} existing={{ ...existing, relation_type: "legacy" }} onClose={vi.fn()} onApply={onApply} />);
    await userEvent.clear(screen.getByLabelText("Relationship verb"));
    await userEvent.type(screen.getByLabelText("Relationship verb"), "signs");
    expect(screen.getByRole("button", { name: "Apply" })).toBeEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onApply).toHaveBeenCalledWith([{ op: "concept_relationship.update", id: "r", name: "signs" }]);
  });

  it("keeps optional fields collapsed while preserving existing values on a core edit", async () => {
    const onApply = vi.fn().mockResolvedValue(true);
    render(<ConceptRelationshipDialog content={content} existing={{ ...existing, reverse_name: "signed by", definition: "Existing detail", source_cardinality: "1", target_cardinality: "0..*" }} onClose={vi.fn()} onApply={onApply} />);
    expect(screen.getByRole("button", { name: "Additional details" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("textbox", { name: "Reverse relationship verb (optional)" })).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Directed relationship" })).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText("Relationship verb"));
    await userEvent.type(screen.getByLabelText("Relationship verb"), "signs");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onApply).toHaveBeenCalledWith([{ op: "concept_relationship.update", id: "r", name: "signs" }]);
  });

  it("prefills both selected endpoints but waits for an explicit relationship verb and apply", async () => {
    const onApply = vi.fn().mockResolvedValue(true);
    render(<ConceptRelationshipDialog content={content} initialSource="entity:b" initialTarget="entity:a" existing={null} onClose={vi.fn()} onApply={onApply} />);
    expect(screen.getByRole("combobox", { name: "From" })).toHaveTextContent("Contract");
    expect(screen.getByRole("combobox", { name: "To" })).toHaveTextContent("Supplier");
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
    expect(onApply).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText("Relationship verb"), "references");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onApply).toHaveBeenCalledWith([expect.objectContaining({ op: "concept_relationship.create", source_entity_id: "b", target_entity_id: "a", name: "references" })]);
  });

  it("shows Not stated and sends only an edited name, with no database-key controls", async () => {
    const onApply = vi.fn().mockResolvedValue(true),
      onClose = vi.fn();
    render(<ConceptRelationshipDialog content={content} existing={existing} onClose={onClose} onApply={onApply} />);
    await userEvent.click(screen.getByRole("button", { name: "Additional details" }));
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
    await userEvent.click(screen.getByRole("button", { name: "Additional details" }));
    await userEvent.type(screen.getByLabelText("Reverse relationship verb (optional)"), "signed by");
    expect(screen.getByTestId("concept-relationship-preview")).toHaveTextContent("Supplier → signs → Contract");
    expect(screen.getByText("Contract → signed by → Supplier")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onApply).toHaveBeenCalledWith([expect.objectContaining({ op: "concept_relationship.create", source_entity_id: "a", target_entity_id: "b", name: "signs", reverse_name: "signed by" })]);
  });

  it("uses existing endpoints when editing and ignores unavailable initial selections", () => {
    const { unmount } = render(<ConceptRelationshipDialog content={content} initialSource="entity:b" initialTarget="entity:missing" existing={existing} onClose={vi.fn()} onApply={vi.fn()} />);
    expect(screen.getByRole("combobox", { name: "From" })).toHaveTextContent("Supplier");
    unmount();
    render(<ConceptRelationshipDialog content={content} initialSource="entity:missing" initialTarget="entity:missing" existing={null} onClose={vi.fn()} onApply={vi.fn()} />);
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
