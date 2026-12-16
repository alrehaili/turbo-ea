import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { DmContent, DmDiscovery } from "@/types";
import type { DiscoveryPlan } from "./discoveryOps";

vi.mock("@/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/client")>();
  return { ...actual, api: { post: vi.fn() } };
});
vi.mock("@/hooks/useMetamodel", () => ({
  useMetamodel: () => ({
    types: [{ key: "BusinessProcess", label: "Business Process", translations: {} }],
    relationTypes: [{ key: "relUses", label: "uses", reverse_label: "is used by", translations: {} }],
    loading: false,
  }),
}));

import { api } from "@/api/client";
import DiscoveryPreviewDialog from "./DiscoveryPreviewDialog";

const DISCOVERY: DmDiscovery = {
  cards: [
    { id: "c-cust", type: "DataObject", name: "Customer", description: "A buyer", role: "concept", in_model: false },
    { id: "c-ord", type: "DataObject", name: "Order", description: null, role: "concept", in_model: false },
    { id: "c-proc", type: "BusinessProcess", name: "Sell", description: null, role: "context", in_model: false },
    { id: "c-dom", type: "DataDomain", name: "Sales", description: null, role: "domain", in_model: false },
  ],
  relations: [
    {
      relation_id: "r1",
      type: "relUses",
      source_id: "c-cust",
      target_id: "c-ord",
      label: "uses (raw)",
      reverse_label: "is used by",
      kind: "concept-concept",
      already_in_model: false,
    },
    {
      relation_id: "r2",
      type: "relProc",
      source_id: "c-proc",
      target_id: "c-cust",
      label: "handles",
      reverse_label: null,
      kind: "concept-context",
      already_in_model: false,
    },
    {
      relation_id: "r3",
      type: "relDom",
      source_id: "c-cust",
      target_id: "c-dom",
      label: "belongs to",
      reverse_label: null,
      kind: "concept-domain",
      already_in_model: false,
    },
  ],
  truncated: false,
};

const CONTENT: DmContent = {
  schema_version: 1,
  kind: "conceptual",
  revision: 2,
  entities: [{ id: "e1", name: "Order", definition: null }],
  attributes: [],
  keys: [],
  relationships: [],
  traces: [],
  descriptions: {},
};

function setup(applied = true) {
  const onApply = vi.fn<(plan: DiscoveryPlan) => Promise<boolean>>().mockResolvedValue(applied);
  const onClose = vi.fn();
  render(
    <DiscoveryPreviewDialog
      open
      modelId="m1"
      cardIds={["c-cust", "c-ord", "c-proc"]}
      content={CONTENT}
      onClose={onClose}
      onApply={onApply}
    />,
  );
  return { onApply, onClose };
}

beforeEach(() => {
  vi.mocked(api.post).mockReset().mockResolvedValue(DISCOVERY);
});

describe("DiscoveryPreviewDialog", () => {
  it("asks the server about the picked cards and lists the three sections", async () => {
    setup();
    expect(await screen.findByLabelText("Include Customer")).toBeChecked();
    expect(api.post).toHaveBeenCalledWith("/data-models/m1/inventory-discovery", {
      card_ids: ["c-cust", "c-ord", "c-proc"],
      include_context: true,
    });
    const context = screen.getByRole("region", { name: "Business context to add" });
    expect(within(context).getByText(/Sell · Business Process/)).toBeInTheDocument();
    const rels = screen.getByRole("region", { name: "Relationships found in the inventory" });
    // The verb comes from the metamodel, not the payload's raw label.
    expect(within(rels).getByText("uses")).toBeInTheDocument();
    expect(within(rels).getByText(/reaches a domain card/)).toBeInTheDocument();
  });

  it("blocks a name that clashes with the model until it is changed", async () => {
    setup();
    await screen.findByLabelText("Include Customer");
    const add = screen.getByRole("button", { name: "Add to model" });
    expect(add).toBeDisabled();
    expect(screen.getByText(/not already used in the model/)).toBeInTheDocument();
    const names = screen.getAllByLabelText("Concept name");
    await userEvent.clear(names[1]);
    await userEvent.type(names[1], "Purchase order");
    expect(add).toBeEnabled();
  });

  it("applies one plan with what is kept and closes", async () => {
    const { onApply, onClose } = setup();
    await screen.findByLabelText("Include Customer");
    const names = screen.getAllByLabelText("Concept name");
    await userEvent.clear(names[1]);
    await userEvent.type(names[1], "Purchase order");
    await userEvent.click(screen.getByRole("button", { name: "Add to model" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const plan = onApply.mock.calls[0][0];
    expect(plan.ops.map((o) => o.op)).toEqual([
      "entity.create",
      "trace.create",
      "entity.create",
      "trace.create",
      "context.create",
      "concept_relationship.create",
      "concept_relationship.create",
    ]);
    // The process → customer relation joins a context card and a concept.
    expect(plan.ops[6]).toMatchObject({ source_context_id: plan.ops[4].id, target_entity_id: plan.ops[0].id });
    expect(plan.ops[2]).toMatchObject({ name: "Purchase order" });
  });

  it("drops a relation whose concept is excluded", async () => {
    const { onApply } = setup();
    await userEvent.click(await screen.findByLabelText("Include Order"));
    const rels = screen.getByRole("region", { name: "Relationships found in the inventory" });
    expect(within(rels).getByText(/one of its cards is not being added/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add to model" }));
    await waitFor(() => expect(onApply).toHaveBeenCalled());
    expect(onApply.mock.calls[0][0].ops.map((o) => o.op)).toEqual([
      "entity.create",
      "trace.create",
      "context.create",
      "concept_relationship.create",
    ]);
  });

  it("stays open when the command is refused", async () => {
    const { onApply, onClose } = setup(false);
    await userEvent.click(await screen.findByLabelText("Include Order"));
    await userEvent.click(screen.getByRole("button", { name: "Add to model" }));
    await waitFor(() => expect(onApply).toHaveBeenCalled());
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Add to model" })).toBeEnabled();
  });

  it("asks again without context when the switch is turned off", async () => {
    setup();
    await screen.findByLabelText("Include Customer");
    vi.mocked(api.post).mockResolvedValueOnce({ ...DISCOVERY, relations: [DISCOVERY.relations[0]] });
    await userEvent.click(screen.getByRole("checkbox", { name: "Include business context" }));
    await waitFor(() =>
      expect(api.post).toHaveBeenLastCalledWith("/data-models/m1/inventory-discovery", {
        card_ids: ["c-cust", "c-ord", "c-proc"],
        include_context: false,
      }),
    );
    const rels = screen.getByRole("region", { name: "Relationships found in the inventory" });
    await waitFor(() => expect(within(rels).queryByText(/reaches a context/)).not.toBeInTheDocument());
  });

  it("shows the server's refusal and the truncation warning", async () => {
    vi.mocked(api.post).mockRejectedValueOnce(new Error("Card not found"));
    setup();
    expect(await screen.findByText("Card not found")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add to model" })).toBeDisabled();
  });

  it("warns when the server cut the relation list short", async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ ...DISCOVERY, truncated: true });
    setup();
    expect(await screen.findByText(/Only the first 500 relations/)).toBeInTheDocument();
  });
});
