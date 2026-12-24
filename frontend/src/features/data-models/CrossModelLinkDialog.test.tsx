import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { dmContent } from "@/test/fixtures/dataModel";
import type { DmContent, DmTrace } from "@/types";

const query = vi.fn();
vi.mock("@/hooks/useApiQuery", () => ({ useApiQuery: (path: string | null) => query(path) }));

import CrossModelLinkDialog from "./CrossModelLinkDialog";
import type { LinkSpec } from "./crossModelLinks";

const trace = (entity_id: string, card_id: string, name: string): DmTrace => ({
  id: `${entity_id}-${card_id}`,
  entity_id,
  card_id,
  mapping_kind: "realizes_concept",
  rationale: null,
  card: { id: card_id, type: "DataObject", name },
});

const conceptual: DmContent = {
  ...dmContent({ kind: "conceptual" }),
  entities: [
    { id: "c-dept", name: "Department", definition: null },
    { id: "c-emp", name: "Employee", definition: null },
  ],
  traces: [trace("c-emp", "card-emp", "Employee Data")],
};

const responses: Record<string, unknown> = {
  "/data-models": [
    { id: "cm", name: "Employee Conceptual", kind: "conceptual", status: "published" },
    { id: "lm", name: "Another Logical", kind: "logical", status: "draft" },
    { id: "old", name: "Archived Concepts", kind: "conceptual", status: "archived" },
  ],
  "/data-models/cm": { id: "cm", revisions: [{ number: 1, semantic_hash: "h", published_at: null }] },
  "/data-models/cm/content": conceptual,
  "/data-models/cm/revisions/1": { number: 1, semantic: { ...conceptual, entities: [conceptual.entities[1]] } },
};

beforeEach(() => {
  query.mockReset();
  query.mockImplementation((path: string | null) => ({
    data: path ? responses[path] : undefined,
    error: null,
    loading: false,
  }));
});

function setup(
  source: DmContent = dmContent({ traces: [trace("cust", "card-emp", "Employee Data")] }),
  spec: LinkSpec = { kind: "refines", targetKinds: ["conceptual"] },
) {
  const onApply = vi.fn();
  const onClose = vi.fn();
  render(
    <CrossModelLinkDialog
      open
      content={source}
      entityId="cust"
      spec={spec}
      onClose={onClose}
      onApply={onApply}
    />,
  );
  return { onApply, onClose };
}

async function choose(label: string, option: RegExp) {
  await userEvent.click(screen.getByRole("combobox", { name: label }));
  await userEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: option }));
}

describe("CrossModelLinkDialog (assessment F04)", () => {
  it("offers only viewable models of the level the link points to", async () => {
    setup();
    await userEvent.click(screen.getByRole("combobox", { name: "Model" }));
    const options = within(screen.getByRole("listbox")).getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(["Employee Conceptual"]);
  });

  it("offers logical models first, then conceptual ones, to a physical table", async () => {
    setup(undefined, { kind: "implements", targetKinds: ["logical", "conceptual"] });
    await userEvent.click(screen.getByRole("combobox", { name: "Model" }));
    const options = within(screen.getByRole("listbox")).getAllByRole("option").map((o) => o.textContent);
    expect(options).toHaveLength(2);
    expect(options[0]).toContain("Another Logical");
    expect(options[1]).toContain("Employee Conceptual");
  });

  it("suggests the concept that shares an inventory card, and sends one link.create", async () => {
    const { onApply } = setup();
    expect(screen.getByRole("button", { name: "Link" })).toBeDisabled();
    await choose("Model", /Employee Conceptual/);
    await userEvent.click(screen.getByRole("combobox", { name: "Entity" }));
    const options = within(screen.getByRole("listbox")).getAllByRole("option");
    expect(options[0]).toHaveTextContent("Employee");
    expect(options[0]).toHaveTextContent("Same inventory card: Employee Data");
    expect(options[0]).toHaveTextContent("Suggested");
    expect(options[1]).toHaveTextContent("Department");
    expect(options[1]).not.toHaveTextContent("Suggested");
    // Nothing is linked by the suggestion alone.
    expect(onApply).not.toHaveBeenCalled();
    await userEvent.click(options[0]);
    await userEvent.click(screen.getByRole("button", { name: "Link" }));
    expect(onApply).toHaveBeenCalledWith([
      { op: "link.create", entity_id: "cust", to_model_id: "cm", to_entity_id: "c-emp", kind: "refines", to_revision_number: null },
    ]);
  });

  it("pins the link to a published revision and lists that revision's entities", async () => {
    const { onApply } = setup();
    await choose("Model", /Employee Conceptual/);
    await choose("Version", /Published revision 1/);
    expect(query).toHaveBeenCalledWith("/data-models/cm/revisions/1");
    await userEvent.click(screen.getByRole("combobox", { name: "Entity" }));
    const options = within(screen.getByRole("listbox")).getAllByRole("option");
    expect(options).toHaveLength(1);
    await userEvent.click(options[0]);
    await userEvent.click(screen.getByRole("button", { name: "Link" }));
    expect(onApply).toHaveBeenCalledWith([
      { op: "link.create", entity_id: "cust", to_model_id: "cm", to_entity_id: "c-emp", kind: "refines", to_revision_number: 1 },
    ]);
  });

  it("says when no model of that level is available", () => {
    responses["/data-models"] = [{ id: "lm", name: "Only Logical", kind: "logical", status: "draft" }];
    setup();
    expect(screen.getByText("No conceptual model is available to you.")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Model" })).not.toBeInTheDocument();
  });
});
