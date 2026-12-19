import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  ApiError: class extends Error {},
}));

vi.mock("@/hooks/useResolveLabel", () => ({
  useTypeLabel: () => () => "Application",
}));

// The picker searches cards; a stub stands in for it.
vi.mock("@/components/CardPicker", () => ({
  default: () => <div data-testid="card-picker" />,
}));

import "@/i18n";
import type { Card } from "@/types";
import SuccessorFieldSection from "./SuccessorFieldSection";

function makeCard(overrides: Partial<Card> = {}): Card {
  return {
    id: "c1",
    type: "Application",
    name: "Portal",
    architecture_state: "target",
    change_type: "replace",
    successor_id: null,
    ...overrides,
  } as Card;
}

describe("SuccessorFieldSection", () => {
  it("renders nothing for a card that is not in the target state", () => {
    const { container } = render(
      <SuccessorFieldSection
        card={makeCard({ architecture_state: "current" })}
        canEdit
        onUpdate={vi.fn()}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the change-type label for a target-state card", () => {
    render(<SuccessorFieldSection card={makeCard()} canEdit onUpdate={vi.fn()} />);
    expect(screen.getByText(/replaced by/i)).toBeInTheDocument();
  });

  it("survives a card moving in and out of the target state", () => {
    // Before the hooks were moved above the early return, the second render
    // called fewer hooks than the first and React threw.
    const onUpdate = vi.fn();
    const { rerender, container } = render(
      <SuccessorFieldSection card={makeCard()} canEdit onUpdate={onUpdate} />,
    );
    rerender(
      <SuccessorFieldSection
        card={makeCard({ architecture_state: "current" })}
        canEdit
        onUpdate={onUpdate}
      />,
    );
    expect(container).toBeEmptyDOMElement();
    rerender(<SuccessorFieldSection card={makeCard()} canEdit onUpdate={onUpdate} />);
    expect(screen.getByText(/replaced by/i)).toBeInTheDocument();
  });

  it("opens the picker dialog from the edit button", () => {
    render(<SuccessorFieldSection card={makeCard()} canEdit onUpdate={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /edit/i }));
    expect(screen.getByTestId("card-picker")).toBeInTheDocument();
    // Assessment F05: says this field, not Lineage, classifies the change.
    expect(screen.getByTestId("succeeds-help")).toHaveTextContent(
      "This field classifies the change in Gap Analysis",
    );
  });
});
