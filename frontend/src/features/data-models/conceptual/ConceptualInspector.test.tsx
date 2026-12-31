import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { restingStyle } from "@/test/restingStyle";
import { MemoryRouter } from "react-router";
import type { DmContent } from "@/types";
import ConceptualInspector from "./ConceptualInspector";
import en from "@/i18n/locales/en/diagrams.json";

vi.mock("@/hooks/useApiQuery", () => ({ useApiQuery: () => ({ data: undefined, loading: false }) }));
vi.mock("@/hooks/useMetamodel", () => ({ useMetamodel: () => ({ types: [] }) }));
const NO_RELATIONSHIPS = en.dataModels.conceptual.noRelationships;
const content = {
  entities: [{ id: "e", name: "Supplier", definition: "A party", group_id: null }],
  groups: [{ id: "g", name: "Supply", description: "Procurement", ordinal: 0, domain_card_id: null }],
  context_refs: [{ id: "c", card_id: "card", role: "context" }],
  traces: [],
} as unknown as DmContent;

describe("conceptual inspector", () => {
  it("keeps business relationships separate from collapsed technical references", async () => {
    const onSelect = vi.fn(), onAdd = vi.fn(), onRun = vi.fn();
    const richer = { ...content, entities: [...content.entities, { id: "b", name: "Contract", definition: null }], attributes: [{ id: "attr", entity_id: "e", name: "legacy_code" }], keys: [], concept_relationships: [{ id: "r", name: "signs", source_entity_id: "e", target_entity_id: "b", source_context_id: null, target_context_id: null, directed: true }] } as unknown as DmContent;
    render(<MemoryRouter><ConceptualInspector content={richer} selected={{ kind: "concept", id: "e" }} readOnly onRun={onRun} onSelectRelationship={onSelect} onAddRelationship={onAdd} /></MemoryRouter>);
    expect(screen.getByRole("button", { name: /Business relationships \(1\)/ })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: /Technical references — read-only/ })).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(screen.getByRole("button", { name: "Supplier → signs → Contract" }));
    expect(onSelect).toHaveBeenCalledWith("r");
    expect(screen.getByRole("button", { name: "Add business relationship" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: /Technical references — read-only/ }));
    expect(screen.getByText("legacy_code")).toBeInTheDocument();
    expect(onRun).not.toHaveBeenCalled();
  });

  it("edits a draft concept without creating an inventory card or a key", async () => {
    const run = vi.fn().mockResolvedValue(true);
    render(
      <MemoryRouter>
        <ConceptualInspector content={content} selected={{ kind: "concept", id: "e" }} readOnly={false} onRun={run} />
      </MemoryRouter>,
    );
    await userEvent.clear(screen.getByLabelText("Name"));
    await userEvent.type(screen.getByLabelText("Name"), "Vendor");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(run).toHaveBeenCalledWith([
      { op: "entity.update", id: "e", name: "Vendor", definition: "A party", group_id: null },
    ]);
  });
  it("edits a group without deleting its concepts or an unseen domain association", async () => {
    const run = vi.fn().mockResolvedValue(true);
    render(
      <MemoryRouter>
        <ConceptualInspector content={content} selected={{ kind: "group", id: "g" }} readOnly={false} onRun={run} />
      </MemoryRouter>,
    );
    await userEvent.type(screen.getByLabelText("Name"), " chain");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(run).toHaveBeenCalledWith([
      { op: "group.update", id: "g", name: "Supply chain", description: "Procurement", ordinal: 0 },
    ]);
  });
  it("keeps editing disabled for a reader", () => {
    render(
      <MemoryRouter>
        <ConceptualInspector content={content} selected={{ kind: "concept", id: "e" }} readOnly onRun={vi.fn()} />
      </MemoryRouter>,
    );
    expect(screen.getByLabelText("Name")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
  });
  it("retains a dirty draft across server refreshes and resets it explicitly", async () => {
    const onDirtyChange = vi.fn();
    const renderEditor = (data: DmContent) => (
      <MemoryRouter>
        <ConceptualInspector content={data} selected={{ kind: "concept", id: "e" }} readOnly={false}
          onRun={vi.fn()} onDirtyChange={onDirtyChange} />
      </MemoryRouter>
    );
    const { rerender } = render(renderEditor(content));
    await userEvent.clear(screen.getByLabelText("Name"));
    await userEvent.type(screen.getByLabelText("Name"), "Local draft");
    const updated = { ...content, entities: [{ ...content.entities[0], name: "Server name" }] };
    rerender(renderEditor(updated));
    expect(screen.getByLabelText("Name")).toHaveValue("Local draft");
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    await userEvent.click(screen.getByRole("button", { name: "Discard changes" }));
    expect(screen.getByLabelText("Name")).toHaveValue("Server name");
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it("keeps a failed save dirty and clears the warning only after success", async () => {
    const run = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    render(<MemoryRouter><ConceptualInspector content={content} selected={{ kind: "concept", id: "e" }} readOnly={false} onRun={run} /></MemoryRouter>);
    await userEvent.type(screen.getByLabelText("Name"), " draft");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(screen.getByText("Unapplied changes")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(screen.queryByText("Unapplied changes")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
  });

  it("lists a context card's relationships as text when they cannot be opened, undirected ones with a two-way arrow", () => {
    const withRels = { ...content, entities: [...content.entities], concept_relationships: [
      { id: "r1", name: "supplies", source_entity_id: "e", target_entity_id: null, source_context_id: null, target_context_id: "c", directed: false },
    ], card_labels: { card: { name: "Procurement", type: "Process" } } } as unknown as DmContent;
    render(<MemoryRouter><ConceptualInspector content={withRels} selected={{ kind: "context", id: "c" }} readOnly={false} onRun={vi.fn()} /></MemoryRouter>);
    expect(screen.getByText("Supplier ↔ supplies ↔ Procurement")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /supplies/ })).not.toBeInTheDocument();
    expect(screen.queryByText("No relationships yet.")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add business relationship" })).not.toBeInTheDocument();
  });
  it("says a concept has no relationships yet and offers Add once two ends exist", async () => {
    const onAdd = vi.fn();
    render(<MemoryRouter><ConceptualInspector content={content} selected={{ kind: "concept", id: "e" }} readOnly={false} onRun={vi.fn()} onAddRelationship={onAdd} onSelectRelationship={vi.fn()} /></MemoryRouter>);
    expect(screen.getByRole("button", { name: /Business relationships \(0\)/ })).toBeInTheDocument();
    expect(screen.getByText(NO_RELATIONSHIPS)).toBeInTheDocument();
    // One concept plus one context card is exactly two possible ends.
    const add = screen.getByRole("button", { name: "Add business relationship" });
    expect(add).toBeEnabled();
    await userEvent.click(add);
    expect(onAdd).toHaveBeenCalledTimes(1);
  });
  it("keeps Add disabled with fewer than two ends, counting a missing context list as none", () => {
    const lone = { ...content, context_refs: undefined } as unknown as DmContent;
    render(<MemoryRouter><ConceptualInspector content={lone} selected={{ kind: "concept", id: "e" }} readOnly={false} onRun={vi.fn()} onAddRelationship={vi.fn()} /></MemoryRouter>);
    expect(screen.getByRole("button", { name: "Add business relationship" })).toBeDisabled();
  });
  it("shows no business relationships section for a group", () => {
    render(<MemoryRouter><ConceptualInspector content={content} selected={{ kind: "group", id: "g" }} readOnly={false} onRun={vi.fn()} onAddRelationship={vi.fn()} /></MemoryRouter>);
    expect(screen.queryByRole("button", { name: /Business relationships/ })).not.toBeInTheDocument();
  });
  it("opens a relationship from a left-aligned, sentence-case row", async () => {
    const onSelect = vi.fn();
    const withRel = { ...content, concept_relationships: [{ id: "r", name: "signs", source_entity_id: "e", target_entity_id: null, source_context_id: null, target_context_id: "c", directed: true }] } as unknown as DmContent;
    render(<MemoryRouter><ConceptualInspector content={withRel} selected={{ kind: "concept", id: "e" }} readOnly={false} onRun={vi.fn()} onSelectRelationship={onSelect} /></MemoryRouter>);
    const row = screen.getByRole("button", { name: /Supplier → signs →/ });
    expect(restingStyle(row)).toHaveStyle({ textTransform: "none", justifyContent: "flex-start", textAlign: "start" });
    expect(screen.queryByText(NO_RELATIONSHIPS)).not.toBeInTheDocument();
    await userEvent.click(row);
    expect(onSelect).toHaveBeenCalledWith("r");
  });
  it("says a concept is only in this model and offers to register it, until it is linked", async () => {
    const onRegister = vi.fn();
    const { unmount } = render(<MemoryRouter><ConceptualInspector content={content} selected={{ kind: "concept", id: "e" }} readOnly={false} onRun={vi.fn()} onRegister={onRegister} /></MemoryRouter>);
    expect(screen.getByText("This concept exists only in this model.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Register in the inventory" }));
    expect(onRegister).toHaveBeenCalledTimes(1);
    unmount();
    const linked = { ...content, traces: [{ id: "t", entity_id: "e", card_id: "k", mapping_kind: "realizes_concept", card: { id: "k", type: "DataObject", name: "Supplier" } }] } as unknown as DmContent;
    render(<MemoryRouter><ConceptualInspector content={linked} selected={{ kind: "concept", id: "e" }} readOnly={false} onRun={vi.fn()} onRegister={onRegister} /></MemoryRouter>);
    expect(screen.getByText("Linked to an inventory card")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Register in the inventory" })).not.toBeInTheDocument();
  });
  it("shows no technical section for a concept without attributes or keys", () => {
    render(<MemoryRouter><ConceptualInspector content={{ ...content, attributes: [], keys: [] } as unknown as DmContent} selected={{ kind: "concept", id: "e" }} readOnly={false} onRun={vi.fn()} /></MemoryRouter>);
    expect(screen.queryByRole("button", { name: /Technical references/ })).not.toBeInTheDocument();
  });
});
