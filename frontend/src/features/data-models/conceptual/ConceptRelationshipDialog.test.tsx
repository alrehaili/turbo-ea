import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { DmConceptRelationship, DmContent } from "@/types";
import ConceptRelationshipDialog from "./ConceptRelationshipDialog";
import { emptyForm } from "./relationshipForm";

const catalogue = vi.hoisted(() => ({ types: [] as { key: string; label: string; source_type_key: string; target_type_key: string }[], eligible: [] as string[], rolesLoading: false, rolesFailed: false, metamodelLoading: false }));
vi.mock("@/hooks/useMetamodel", () => ({ useMetamodel: () => ({ relationTypes: catalogue.types, loading: catalogue.metamodelLoading }) }));
vi.mock("@/hooks/useApiQuery", () => ({ useApiQuery: () => (catalogue.rolesLoading ? { data: undefined, loading: true } : catalogue.rolesFailed ? { data: undefined, loading: false, error: new Error("x") } : { data: { eligible_relation_types: catalogue.eligible, concept_types: ["DataObject"] }, loading: false }) }));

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

beforeEach(() => { catalogue.types = []; catalogue.eligible = []; catalogue.rolesLoading = false; catalogue.rolesFailed = false; catalogue.metamodelLoading = false; });
describe("conceptual relationship dialog", () => {
  it("explains empty compatibility and swaps endpoint cardinalities", async () => {
    const onApply = vi.fn().mockResolvedValue(true);
    render(<ConceptRelationshipDialog content={content} existing={{ ...existing, source_cardinality: "1", target_cardinality: "0..*" }} onClose={vi.fn()} onApply={onApply} />);
    await userEvent.click(screen.getByRole("button", { name: "Additional details" }));
    expect(screen.getByText(/No configured inventory relation type matches/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Swap endpoints" }));
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onApply).toHaveBeenCalledWith([expect.objectContaining({ source_entity_id: "b", target_entity_id: "a", source_cardinality: "0..*", target_cardinality: "1" })]);
  });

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
    await userEvent.type(screen.getByRole("textbox", { name: /Relationship verb/ }), "uses");
    await userEvent.click(screen.getByRole("button", { name: "Additional details" }));
    await userEvent.click(screen.getByRole("combobox", { name: "Inventory relation type" }));
    expect(screen.getByRole("option", { name: "uses data" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "owns data" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "reverse type" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("option", { name: "uses data" }));
    await userEvent.click(screen.getByRole("combobox", { name: "From" }));
    await userEvent.click(screen.getByRole("option", { name: "Contract" }));
    expect(screen.getByText(/This mapping does not match/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Apply|Add business relationship/ })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Use model-local relationship" }));
    expect(screen.getByRole("button", { name: /Apply|Add business relationship/ })).toBeEnabled();
    expect(onApply).not.toHaveBeenCalled();
  });

  it("validates required wording and lengths inline and summarizes optional values", async () => {
    render(<ConceptRelationshipDialog content={content} existing={null} initialSource="entity:a" initialTarget="entity:b" onClose={vi.fn()} onApply={vi.fn()} />);
    await userEvent.click(screen.getByRole("textbox", { name: /Relationship verb/ }));
    await userEvent.tab();
    expect(screen.getByText("Enter a relationship verb.")).toBeInTheDocument();
    // Pasted: 201 key presses can outlast the test on a busy runner.
    await userEvent.click(screen.getByRole("textbox", { name: /Relationship verb/ }));
    await userEvent.paste("x".repeat(201));
    expect(screen.getByText("Use 200 characters or fewer.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Apply|Add business relationship/ })).toBeDisabled();
    await userEvent.clear(screen.getByRole("textbox", { name: /Relationship verb/ }));
    await userEvent.type(screen.getByRole("textbox", { name: /Relationship verb/ }), "signs");
    await userEvent.click(screen.getByRole("button", { name: "Additional details" }));
    await userEvent.type(screen.getByLabelText("Reverse relationship verb (optional)"), "signed by");
    await userEvent.type(screen.getByLabelText("Definition"), "An agreement");
    await userEvent.click(screen.getByRole("button", { name: "Additional details" }));
    expect(screen.getByText(/Reverse: signed by · Definition set/)).toBeInTheDocument();
  });

  it("preserves an unchanged legacy mapping when only wording changes", async () => {
    const onApply = vi.fn().mockResolvedValue(true);
    render(<ConceptRelationshipDialog content={content} existing={{ ...existing, relation_type: "legacy" }} onClose={vi.fn()} onApply={onApply} />);
    await userEvent.clear(screen.getByRole("textbox", { name: /Relationship verb/ }));
    await userEvent.type(screen.getByRole("textbox", { name: /Relationship verb/ }), "signs");
    expect(screen.getByRole("button", { name: /Apply|Add business relationship/ })).toBeEnabled();
    await userEvent.click(screen.getByRole("button", { name: /Apply|Add business relationship/ }));
    expect(onApply).toHaveBeenCalledWith([{ op: "concept_relationship.update", id: "r", name: "signs" }]);
  });

  it("keeps optional fields collapsed while preserving existing values on a core edit", async () => {
    const onApply = vi.fn().mockResolvedValue(true);
    render(<ConceptRelationshipDialog content={content} existing={{ ...existing, reverse_name: "signed by", definition: "Existing detail", source_cardinality: "1", target_cardinality: "0..*" }} onClose={vi.fn()} onApply={onApply} />);
    expect(screen.getByRole("button", { name: "Additional details" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("textbox", { name: "Reverse relationship verb (optional)" })).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Directed relationship" })).toBeInTheDocument();
    await userEvent.clear(screen.getByRole("textbox", { name: /Relationship verb/ }));
    await userEvent.type(screen.getByRole("textbox", { name: /Relationship verb/ }), "signs");
    await userEvent.click(screen.getByRole("button", { name: /Apply|Add business relationship/ }));
    expect(onApply).toHaveBeenCalledWith([{ op: "concept_relationship.update", id: "r", name: "signs" }]);
  });

  it("prefills both selected endpoints but waits for an explicit relationship verb and apply", async () => {
    const onApply = vi.fn().mockResolvedValue(true);
    render(<ConceptRelationshipDialog content={content} initialSource="entity:b" initialTarget="entity:a" existing={null} onClose={vi.fn()} onApply={onApply} />);
    expect(screen.getByRole("combobox", { name: "From" })).toHaveTextContent("Contract");
    expect(screen.getByRole("combobox", { name: "To" })).toHaveTextContent("Supplier");
    expect(screen.getByRole("button", { name: /Apply|Add business relationship/ })).toBeDisabled();
    expect(onApply).not.toHaveBeenCalled();
    await userEvent.type(screen.getByRole("textbox", { name: /Relationship verb/ }), "references");
    await userEvent.click(screen.getByRole("button", { name: /Apply|Add business relationship/ }));
    expect(onApply).toHaveBeenCalledWith([expect.objectContaining({ op: "concept_relationship.create", source_entity_id: "b", target_entity_id: "a", name: "references" })]);
  });

  it("shows Not stated and sends only an edited name, with no database-key controls", async () => {
    const onApply = vi.fn().mockResolvedValue(true),
      onClose = vi.fn();
    render(<ConceptRelationshipDialog content={content} existing={existing} onClose={onClose} onApply={onApply} />);
    await userEvent.click(screen.getByRole("button", { name: "Additional details" }));
    expect(screen.getAllByText("Not stated").length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(/foreign key/i)).not.toBeInTheDocument();
    await userEvent.clear(screen.getByRole("textbox", { name: /Relationship verb/ }));
    await userEvent.type(screen.getByRole("textbox", { name: /Relationship verb/ }), "signs");
    await userEvent.click(screen.getByRole("button", { name: /Apply|Add business relationship/ }));
    expect(onApply).toHaveBeenCalledWith([{ op: "concept_relationship.update", id: "r", name: "signs" }]);
    expect(onClose).toHaveBeenCalledOnce();
  });
  it("prefills a selected source and previews both directions before creating", async () => {
    const onApply = vi.fn().mockResolvedValue(true);
    render(<ConceptRelationshipDialog content={content} initialSource="entity:a" existing={null} onClose={vi.fn()} onApply={onApply} />);
    expect(screen.getByRole("combobox", { name: "From" })).toHaveTextContent("Supplier");
    expect(screen.getByRole("button", { name: /Apply|Add business relationship/ })).toBeDisabled();
    await userEvent.click(screen.getByRole("combobox", { name: "To" }));
    await userEvent.click(screen.getByRole("option", { name: "Contract" }));
    await userEvent.type(screen.getByRole("textbox", { name: /Relationship verb/ }), "signs");
    await userEvent.click(screen.getByRole("button", { name: "Additional details" }));
    await userEvent.type(screen.getByLabelText("Reverse relationship verb (optional)"), "signed by");
    expect(screen.getByTestId("concept-relationship-preview")).toHaveTextContent("Supplier → signs → Contract");
    expect(screen.getByText("Contract → signed by → Supplier")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Apply|Add business relationship/ }));
    expect(onApply).toHaveBeenCalledWith([expect.objectContaining({ op: "concept_relationship.create", source_entity_id: "a", target_entity_id: "b", name: "signs", reverse_name: "signed by" })]);
  });

  it("uses existing endpoints when editing and ignores unavailable initial selections", () => {
    const { unmount } = render(<ConceptRelationshipDialog content={content} initialSource="entity:b" initialTarget="entity:missing" existing={existing} onClose={vi.fn()} onApply={vi.fn()} />);
    expect(screen.getByRole("combobox", { name: "From" })).toHaveTextContent("Supplier");
    unmount();
    render(<ConceptRelationshipDialog content={content} initialSource="entity:missing" initialTarget="entity:missing" existing={null} onClose={vi.fn()} onApply={vi.fn()} />);
    expect(screen.getByTestId("concept-relationship-preview")).toHaveTextContent("Choose source");
    expect(screen.getByRole("button", { name: /Apply|Add business relationship/ })).toBeDisabled();
  });

  it("prefills business context endpoints and uses an undirected preview without introducing cardinality", async () => {
    const withContext = { ...content, context_refs: [{ id: "ctx", card_id: "card", role: "context", ordinal: 0, card: { id: "card", name: "Procurement", type: "Organization", status: "ACTIVE" } }] } as DmContent;
    render(<ConceptRelationshipDialog content={withContext} initialSource="context:ctx" existing={null} onClose={vi.fn()} onApply={vi.fn()} />);
    expect(screen.getByRole("combobox", { name: "From" })).toHaveTextContent("Procurement");
    await userEvent.click(screen.getByRole("combobox", { name: "To" }));
    await userEvent.click(screen.getByRole("option", { name: "Contract" }));
    await userEvent.type(screen.getByRole("textbox", { name: /Relationship verb/ }), "uses");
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
    await userEvent.type(screen.getByRole("textbox", { name: /Relationship verb/ }), " changed");
    await userEvent.click(screen.getByRole("button", { name: /Apply|Add business relationship/ }));
    expect(onClose).not.toHaveBeenCalled();
  });

  describe("drafts, Back and the mapping check", () => {
    const apply = () => screen.getByRole("button", { name: /Apply|Add business relationship/ });
    const typed = [{ key: "uses", label: "uses data", source_type_key: "DataObject", target_type_key: "DataObject" }];

    it("restores a draft's endpoints and wording when no endpoints are passed, dropping one that no longer exists", () => {
      const draft = { ...emptyForm("entity:b", "entity:a"), name: "references" };
      const { unmount } = render(<ConceptRelationshipDialog content={content} existing={null} initialDraft={draft} onClose={vi.fn()} onApply={vi.fn()} />);
      expect(screen.getByRole("combobox", { name: "From" })).toHaveTextContent("Contract");
      expect(screen.getByRole("combobox", { name: "To" })).toHaveTextContent("Supplier");
      expect(screen.getByRole("textbox", { name: /Relationship verb/ })).toHaveValue("references");
      unmount();
      render(<ConceptRelationshipDialog content={content} existing={null} initialDraft={{ ...draft, target: "entity:gone" }} onClose={vi.fn()} onApply={vi.fn()} />);
      expect(screen.getByRole("combobox", { name: "From" })).toHaveTextContent("Contract");
      expect(screen.getByTestId("concept-relationship-preview")).toHaveTextContent("Contract → references → Choose target");
    });

    it("lets passed endpoints win over the draft's", () => {
      render(<ConceptRelationshipDialog content={content} existing={null} initialDraft={{ ...emptyForm("entity:b", "entity:a"), name: "x" }} initialSource="entity:a" initialTarget="entity:b" onClose={vi.fn()} onApply={vi.fn()} />);
      expect(screen.getByTestId("concept-relationship-preview")).toHaveTextContent("Supplier → x → Contract");
    });

    it("hands the whole draft back on Back, and offers Back only for a new relationship", async () => {
      const onBack = vi.fn();
      const { unmount } = render(<ConceptRelationshipDialog content={content} existing={null} initialSource="entity:a" initialTarget="entity:b" onBack={onBack} onClose={vi.fn()} onApply={vi.fn()} />);
      await userEvent.type(screen.getByRole("textbox", { name: /Relationship verb/ }), "signs");
      await userEvent.click(screen.getByRole("button", { name: "Back to endpoint selection" }));
      expect(onBack).toHaveBeenCalledWith(expect.objectContaining({ source: "entity:a", target: "entity:b", name: "signs" }));
      unmount();
      const { unmount: unmountEdit } = render(<ConceptRelationshipDialog content={content} existing={existing} onBack={onBack} onClose={vi.fn()} onApply={vi.fn()} />);
      expect(screen.queryByRole("button", { name: "Back to endpoint selection" })).not.toBeInTheDocument();
      unmountEdit();
      render(<ConceptRelationshipDialog content={content} existing={null} onClose={vi.fn()} onApply={vi.fn()} />);
      expect(screen.queryByRole("button", { name: "Back to endpoint selection" })).not.toBeInTheDocument();
    });

    it("waits for relation types to load before a typed relationship can be added", async () => {
      catalogue.rolesLoading = true;
      catalogue.types = typed;
      render(<ConceptRelationshipDialog content={content} existing={null} initialDraft={{ ...emptyForm("entity:a", "entity:b"), name: "uses", relationType: "uses" }} onClose={vi.fn()} onApply={vi.fn()} />);
      await userEvent.click(screen.getByRole("button", { name: "Additional details" }));
      expect(screen.getByText("Loading compatible relation types…")).toBeInTheDocument();
      expect(screen.getByRole("combobox", { name: "Inventory relation type" })).toHaveAttribute("aria-disabled", "true");
      expect(apply()).toBeDisabled();
    });

    it("waits for the metamodel too", async () => {
      catalogue.metamodelLoading = true;
      catalogue.types = typed;
      catalogue.eligible = ["uses"];
      render(<ConceptRelationshipDialog content={content} existing={null} initialDraft={{ ...emptyForm("entity:a", "entity:b"), name: "uses", relationType: "uses" }} onClose={vi.fn()} onApply={vi.fn()} />);
      expect(apply()).toBeDisabled();
      await userEvent.click(screen.getByRole("button", { name: "Additional details" }));
      expect(screen.getByRole("combobox", { name: "Inventory relation type" })).toHaveAttribute("aria-disabled", "true");
    });

    it("leaves the mapping to the server when relation types fail to load, instead of blocking Add", async () => {
      catalogue.rolesFailed = true;
      catalogue.types = typed;
      const onApply = vi.fn().mockResolvedValue(true);
      render(<ConceptRelationshipDialog content={content} existing={null} initialDraft={{ ...emptyForm("entity:a", "entity:b"), name: "uses", relationType: "uses" }} onClose={vi.fn()} onApply={onApply} />);
      expect(screen.queryByText(/This mapping does not match/)).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Additional details" }));
      expect(screen.getByText(/Inventory relation types could not be loaded/)).toBeInTheDocument();
      expect(apply()).toBeEnabled();
      await userEvent.click(apply());
      expect(onApply).toHaveBeenCalledWith([expect.objectContaining({ relation_type: "uses" })]);
    });

    it("accepts a compatible type, summarises it and offers it as an option", async () => {
      catalogue.types = typed;
      catalogue.eligible = ["uses"];
      render(<ConceptRelationshipDialog content={content} existing={null} initialDraft={{ ...emptyForm("entity:a", "entity:b"), name: "uses", relationType: "uses", sourceCardinality: "1" }} onClose={vi.fn()} onApply={vi.fn()} />);
      expect(screen.getByText("Mapping: uses data · Cardinality: 1 → Not stated")).toBeInTheDocument();
      expect(apply()).toBeEnabled();
      await userEvent.click(screen.getByRole("button", { name: "Additional details" }));
      expect(screen.getByText(/1 compatible inventory relation types/)).toBeInTheDocument();
      await userEvent.click(screen.getByRole("combobox", { name: "Inventory relation type" }));
      expect(screen.getByRole("option", { name: "uses data" })).not.toHaveAttribute("aria-disabled");
      expect(screen.getAllByRole("option")).toHaveLength(2);
    });

    it("names a stale, unknown mapping as unavailable, opens the details and blocks Add", async () => {
      catalogue.types = typed;
      catalogue.eligible = ["uses"];
      render(<ConceptRelationshipDialog content={content} existing={null} initialDraft={{ ...emptyForm("entity:a", "entity:b"), name: "uses", relationType: "gone", targetCardinality: "0..*" }} onClose={vi.fn()} onApply={vi.fn()} />);
      expect(screen.getByText("Review optional details")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Additional details" })).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByRole("combobox", { name: "Inventory relation type" })).toHaveTextContent("Unavailable relation type");
      expect(apply()).toBeDisabled();
      await userEvent.click(screen.getByRole("combobox", { name: "Inventory relation type" }));
      expect(screen.getByRole("option", { name: "Unavailable relation type" })).toHaveAttribute("aria-disabled", "true");
      expect(screen.getByRole("option", { name: "uses data" })).toBeInTheDocument();
    });

    it("summarises the target cardinality when only it is stated", () => {
      render(<ConceptRelationshipDialog content={content} existing={null} initialDraft={{ ...emptyForm("entity:a", "entity:b"), name: "x", targetCardinality: "0..*" }} onClose={vi.fn()} onApply={vi.fn()} />);
      expect(screen.getByText("Cardinality: Not stated → 0..*")).toBeInTheDocument();
    });

    it("keeps the details open while the reverse wording is too long", async () => {
      render(<ConceptRelationshipDialog content={content} existing={null} initialDraft={{ ...emptyForm("entity:a", "entity:b"), name: "x", reverseName: "y".repeat(201) }} onClose={vi.fn()} onApply={vi.fn()} />);
      const details = screen.getByRole("button", { name: "Additional details" });
      expect(details).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByText("Review optional details")).toBeInTheDocument();
      await userEvent.click(details);
      expect(details).toHaveAttribute("aria-expanded", "true");
      expect(apply()).toBeDisabled();
    });

    it("trims both wordings in the preview and in the summary", () => {
      render(<ConceptRelationshipDialog content={content} existing={null} initialDraft={{ ...emptyForm("entity:a", "entity:b"), name: "  signs  ", reverseName: "  signed by  ", definition: "  " }} onClose={vi.fn()} onApply={vi.fn()} />);
      expect(screen.getByTestId("concept-relationship-preview").textContent).toBe("Supplier → signs → Contract");
      expect(screen.getByText("Contract → signed by → Supplier").textContent).toBe("Contract → signed by → Supplier");
      expect(screen.getByText("Reverse: signed by")).toBeInTheDocument();
    });

    it("says nothing is set when the optional details are empty", () => {
      render(<ConceptRelationshipDialog content={content} existing={null} initialDraft={{ ...emptyForm("entity:a", "entity:b"), name: "x", definition: "   " }} onClose={vi.fn()} onApply={vi.fn()} />);
      expect(screen.getByText("No optional details set")).toBeInTheDocument();
    });
  });

  describe("focus and inline errors", () => {
    it("focuses From first, To once From is known, and the verb once both are", () => {
      const { unmount } = render(<ConceptRelationshipDialog content={content} existing={null} onClose={vi.fn()} onApply={vi.fn()} />);
      expect(screen.getByRole("combobox", { name: "From" })).toHaveFocus();
      unmount();
      const second = render(<ConceptRelationshipDialog content={content} existing={null} initialSource="entity:a" onClose={vi.fn()} onApply={vi.fn()} />);
      expect(screen.getByRole("combobox", { name: "To" })).toHaveFocus();
      second.unmount();
      const third = render(<ConceptRelationshipDialog content={content} existing={null} initialSource="entity:a" initialTarget="entity:b" onClose={vi.fn()} onApply={vi.fn()} />);
      expect(screen.getByRole("textbox", { name: /Relationship verb/ })).toHaveFocus();
      third.unmount();
      render(<ConceptRelationshipDialog content={content} existing={existing} onClose={vi.fn()} onApply={vi.fn()} />);
      expect(screen.getByRole("textbox", { name: /Relationship verb/ })).toHaveFocus();
    });

    it("reports a missing endpoint or verb only after the field is left", async () => {
      render(<ConceptRelationshipDialog content={content} existing={null} onClose={vi.fn()} onApply={vi.fn()} />);
      expect(screen.queryByText("Choose a From endpoint.")).not.toBeInTheDocument();
      expect(screen.queryByText("Choose a To endpoint.")).not.toBeInTheDocument();
      expect(screen.queryByText("Enter a relationship verb.")).not.toBeInTheDocument();
      expect(screen.getByRole("textbox", { name: /Relationship verb/ })).toHaveAttribute("aria-required", "true");
      expect(screen.getByRole("textbox", { name: /Relationship verb/ })).not.toHaveAttribute("aria-invalid", "true");
      await userEvent.tab();
      expect(screen.getByText("Choose a From endpoint.")).toBeInTheDocument();
      expect(screen.queryByText("Choose a To endpoint.")).not.toBeInTheDocument();
      await userEvent.tab();
      expect(screen.getByText("Choose a To endpoint.")).toBeInTheDocument();
    });

    it("clears an endpoint error once the endpoint is chosen", async () => {
      render(<ConceptRelationshipDialog content={content} existing={null} initialSource="entity:a" onClose={vi.fn()} onApply={vi.fn()} />);
      await userEvent.click(screen.getByRole("combobox", { name: "To" }));
      await userEvent.click(screen.getByRole("option", { name: "Contract" }));
      expect(screen.queryByText("Choose a To endpoint.")).not.toBeInTheDocument();
    });

    it("locks direction for an inventory relationship", () => {
      render(<ConceptRelationshipDialog content={content} existing={{ ...existing, origin: "inventory" }} onClose={vi.fn()} onApply={vi.fn()} />);
      expect(screen.getByRole("checkbox", { name: "Directed relationship" })).toBeDisabled();
    });
  });
});
