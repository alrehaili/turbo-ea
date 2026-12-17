import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import type { DmContent } from "@/types";
import ConceptualInspector from "./ConceptualInspector";

vi.mock("@/hooks/useApiQuery", () => ({ useApiQuery: () => ({ data: undefined, loading: false }) }));
vi.mock("@/hooks/useMetamodel", () => ({ useMetamodel: () => ({ types: [] }) }));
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

});
