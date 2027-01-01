/** Suggested links: proposals with their reason, never applied by themselves. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { DmLinkSuggestion } from "@/types";

const query = vi.hoisted(() => ({ data: null as unknown }));
vi.mock("@/hooks/useApiQuery", () => ({ useApiQuery: () => ({ data: query.data, loading: false, error: null }) }));

import LinkSuggestionsDialog, { EntitySuggestions } from "./LinkSuggestions";

const suggestion = (entity: string, target: string, over: Partial<DmLinkSuggestion> = {}): DmLinkSuggestion =>
  ({
    entity_id: `e-${entity}`,
    entity_name: entity,
    kind: "refines",
    to_model: { id: "cm", name: "Concepts", kind: "conceptual" },
    to_entity_id: `c-${target}`,
    to_entity_name: target,
    cards: [{ id: "k", name: "Shared card" }],
    additional: false,
    existing: [],
    ...over,
  }) as DmLinkSuggestion;

/** The element is linked at this level already; the match would be a second link. */
const another = {
  additional: true,
  existing: [{ model: { id: "old", name: "Core concepts", kind: "conceptual" as const }, entity_id: "x", entity_name: "Person" }],
};

const op = (entity: string, target: string) => ({
  op: "link.create",
  entity_id: `e-${entity}`,
  to_model_id: "cm",
  to_entity_id: `c-${target}`,
  kind: "refines",
  to_revision_number: null,
});

beforeEach(() => {
  query.data = { suggestions: [suggestion("Customer", "Party"), suggestion("Order", "Request")], truncated: false };
});

describe("LinkSuggestionsDialog", () => {
  const show = (over: Partial<Parameters<typeof LinkSuggestionsDialog>[0]> = {}) => {
    const props = { modelId: "m", readOnly: false, onRun: vi.fn().mockResolvedValue(true), onClose: vi.fn(), ...over };
    render(<LinkSuggestionsDialog {...props} />);
    return props;
  };

  it("starts with nothing ticked and links only what is ticked", async () => {
    const { onRun, onClose } = show();
    const boxes = screen.getAllByRole("checkbox");
    boxes.forEach((b) => expect(b).not.toBeChecked());
    expect(screen.getByRole("button", { name: "Link 0 matches" })).toBeDisabled();
    expect(screen.getAllByText("Same inventory card: Shared card")).toHaveLength(2);
    await userEvent.click(boxes[0]);
    await userEvent.click(boxes[1]);
    await userEvent.click(boxes[0]);
    await userEvent.click(screen.getByRole("button", { name: "Link 1 match" }));
    expect(onRun).toHaveBeenCalledTimes(1);
    expect(onRun).toHaveBeenCalledWith([op("Order", "Request")]);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("tells a missing link from another possible one, and names what is linked now", () => {
    query.data = { suggestions: [suggestion("Customer", "Party", another), suggestion("Order", "Request")], truncated: false };
    show();
    const missing = within(screen.getByRole("region", { name: "Missing links" }));
    const more = within(screen.getByRole("region", { name: "Other possible links" }));
    expect(missing.getAllByRole("checkbox")).toHaveLength(1);
    expect(missing.getByText("Order")).toBeInTheDocument();
    expect(missing.queryByText(/Linked now to/)).toBeNull();
    expect(more.getByText("Customer")).toBeInTheDocument();
    expect(more.getByText("Linked now to: Person (Core concepts)")).toBeInTheDocument();
    // What is missing comes first.
    expect(screen.getAllByRole("region")[0]).toHaveAccessibleName("Missing links");
  });

  it("stays open with its ticks when the links were refused", async () => {
    const { onRun, onClose } = show({ onRun: vi.fn().mockResolvedValue(false) });
    await userEvent.click(screen.getAllByRole("checkbox")[0]);
    await userEvent.click(screen.getByRole("button", { name: "Link 1 match" }));
    await waitFor(() => expect(onRun).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole("button", { name: "Link 1 match" })).toBeEnabled());
    expect(onClose).not.toHaveBeenCalled();
  });

  it("offers a reader nothing to tick, and says when there is nothing to suggest", () => {
    show({ readOnly: true });
    screen.getAllByRole("checkbox").forEach((b) => expect(b).toBeDisabled());
    query.data = { suggestions: [], truncated: false };
    show();
    expect(screen.getByText(/There is nothing to suggest/)).toBeInTheDocument();
  });
});

describe("EntitySuggestions", () => {
  it("asks before it links one match from the inspector", async () => {
    const onRun = vi.fn();
    render(<EntitySuggestions suggestions={[suggestion("Customer", "Party")]} disabled={false} onRun={onRun} />);
    await userEvent.click(screen.getByRole("button", { name: "Link to Party" }));
    expect(screen.getByText("Link Customer to Party?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText("Link Customer to Party?")).toBeNull();
    expect(onRun).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Link to Party" }));
    await userEvent.click(screen.getByRole("button", { name: "Create link" }));
    expect(onRun).toHaveBeenCalledTimes(1);
    expect(onRun).toHaveBeenCalledWith([op("Customer", "Party")]);
  });

  it("offers a second link as one more, beside the one recorded", async () => {
    const onRun = vi.fn();
    render(<EntitySuggestions suggestions={[suggestion("Customer", "Party", another)]} disabled={false} onRun={onRun} />);
    expect(screen.getByText("Other possible links")).toBeInTheDocument();
    expect(screen.queryByText("Missing links")).toBeNull();
    expect(screen.getByText("Linked now to: Person (Core concepts)")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Link to Party" }));
    await userEvent.click(screen.getByRole("button", { name: "Add another link" }));
    expect(onRun).toHaveBeenCalledWith([op("Customer", "Party")]);
  });

  it("shows nothing without a match", () => {
    const { container } = render(<EntitySuggestions suggestions={[]} disabled={false} onRun={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });
});
