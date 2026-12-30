import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

// "Edit all": one button opens every attribute section, and one Save writes
// all their drafts in a single PATCH. The attribute section is a stand-in
// that shows the session it was handed and reports a draft on demand.

vi.mock("@/api/client", () => ({
  api: { get: vi.fn(), patch: vi.fn(), post: vi.fn(), delete: vi.fn() },
  ApiError: class extends Error {},
}));
vi.mock("@/hooks/useMetamodel", () => ({ useMetamodel: vi.fn() }));
vi.mock("@/hooks/useCalculatedFields", () => ({
  useCalculatedFields: () => ({ calculatedFields: {}, isCalculated: () => false, loading: false }),
}));
vi.mock("@/hooks/useCurrency", () => ({
  useCurrency: () => ({ fmt: (v: number) => `$${v}`, fmtShort: (v: number) => `$${v}`, symbol: "$" }),
}));
vi.mock("@/hooks/usePpmEnabled", () => ({ usePpmEnabled: () => ({ ppmEnabled: false }) }));
vi.mock("@/hooks/useGrcEnabled", () => ({ useGrcEnabled: () => ({ grcEnabled: false }) }));
vi.mock("@/hooks/useCardTabActivity", () => ({
  useCardTabActivity: () => ({ hasUpdates: () => false, noteVisit: vi.fn() }),
}));
vi.mock("@/hooks/AuthContext", () => ({
  useOptionalAuthUser: () => null,
  useAuthContext: () => ({ user: { id: "u1", permissions: { "*": true } } }),
}));
vi.mock("@/hooks/usePermissions", () => ({ usePermissions: () => ({ can: () => true }) }));
vi.mock("@/components/EolLinkSection", () => ({
  default: ({ onSave }: { onSave: (u: Record<string, unknown>) => Promise<void> }) => (
    <button data-testid="save-eol" onClick={() => onSave({ eol: 1 })} />
  ),
}));

vi.mock("@/features/cards/sections", () => {
  type Draft = { values: Record<string, unknown>; cleared: string[]; valid: boolean } | null;
  const nothing = () => null;
  return {
    DescriptionSection: nothing,
    LifecycleSection: nothing,
    AttributeSection: ({
      section,
      editAllOn,
      editAllOff,
      onDraftChange,
    }: {
      section: { section: string; fields: { key: string }[] };
      editAllOn?: number;
      editAllOff?: number;
      onDraftChange?: (d: Draft) => void;
    }) => {
      const key = section.fields[0]?.key ?? section.section;
      const open = !!editAllOn && editAllOn !== editAllOff;
      return (
        <div data-testid={`sec-${key}`} data-open={String(open)}>
          <button onClick={() => onDraftChange?.({ values: { [key]: `new-${key}` }, cleared: [], valid: true })}>
            draft-{key}
          </button>
          <button onClick={() => onDraftChange?.({ values: {}, cleared: [key], valid: true })}>
            clear-{key}
          </button>
          <button onClick={() => onDraftChange?.({ values: {}, cleared: [], valid: false })}>
            invalid-{key}
          </button>
        </div>
      );
    },
    TagsSection: nothing,
    PortfolioDecisionsSection: nothing,
    ReferenceModelSection: nothing,
    KpiPerformanceSection: nothing,
    HierarchySection: nothing,
    RelationsSection: nothing,
    StakeholdersTab: nothing,
    SuccessorsSection: nothing,
    LayeredDependencySection: nothing,
    CommentsTab: nothing,
    TodosTab: nothing,
    ResourcesTab: nothing,
    AdrsTab: nothing,
    HistoryTab: nothing,
    RisksTab: nothing,
    ComplianceTab: nothing,
  };
});

import { api } from "@/api/client";
import { useMetamodel } from "@/hooks/useMetamodel";
import type { Card } from "@/types";
import CardDetailContent from "./CardDetailContent";

const TWO_SECTIONS = [
  { section: "One", fields: [{ key: "a", label: "A", type: "text" }] },
  { section: "Two", fields: [{ key: "b", label: "B", type: "text" }] },
];

function setType(fields_schema: unknown[]) {
  const type = {
    key: "Application",
    label: "Application",
    icon: "apps",
    color: "#0f7eb5",
    has_hierarchy: false,
    has_successors: false,
    subtypes: [],
    fields_schema,
    section_config: {},
  };
  vi.mocked(useMetamodel).mockReturnValue({
    types: [type],
    relationTypes: [],
    loading: false,
    getType: (k: string) => (k === type.key ? type : undefined),
    getRelationsForType: () => [],
    invalidateCache: vi.fn(),
  } as unknown as ReturnType<typeof useMetamodel>);
}

const CARD = {
  id: "card-1",
  name: "Thing",
  type: "Application",
  status: "ACTIVE",
  approval_status: "DRAFT",
  data_quality: 40,
  lifecycle: {},
  attributes: { a: "old-a", b: "old-b", other: "keep" },
  tags: [],
  stakeholders: [],
} as unknown as Card;

const basePerms = {
  can_view: true,
  can_edit: true,
  can_manage_relations: true,
  can_manage_stakeholders: true,
  can_manage_adr_links: false,
};

function renderContent(canEdit = true) {
  const onCardUpdate = vi.fn();
  render(
    <MemoryRouter>
      <CardDetailContent
        card={CARD}
        perms={{ ...basePerms, can_edit: canEdit } as unknown as Parameters<typeof CardDetailContent>[0]["perms"]}
        onCardUpdate={onCardUpdate}
        initialTab={0}
      />
    </MemoryRouter>,
  );
  return { onCardUpdate };
}

beforeEach(() => {
  vi.clearAllMocks();
  setType(TWO_SECTIONS);
  vi.mocked(api.get).mockResolvedValue([]);
  vi.mocked(api.patch).mockResolvedValue({ ...CARD, data_quality: 60 });
});

describe("CardDetailContent — Edit all", () => {
  it("opens every attribute section, then saves all their drafts in one PATCH", async () => {
    const { onCardUpdate } = renderContent();
    expect(screen.getByTestId("sec-a")).toHaveAttribute("data-open", "false");
    fireEvent.click(screen.getByRole("button", { name: /Edit all fields/ }));
    expect(screen.getByTestId("sec-a")).toHaveAttribute("data-open", "true");
    expect(screen.getByTestId("sec-b")).toHaveAttribute("data-open", "true");

    fireEvent.click(screen.getByText("draft-a"));
    fireEvent.click(screen.getByText("clear-b"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save all" }));
    });

    expect(api.patch).toHaveBeenCalledTimes(1);
    expect(api.patch).toHaveBeenCalledWith("/cards/card-1", {
      attributes: { a: "new-a", other: "keep" },
    });
    expect(onCardUpdate).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("sec-a")).toHaveAttribute("data-open", "false");
    expect(screen.getByRole("button", { name: /Edit all fields/ })).toBeInTheDocument();
  });

  it("saves nothing while a section's draft is invalid, and says so", async () => {
    renderContent();
    fireEvent.click(screen.getByRole("button", { name: /Edit all fields/ }));
    fireEvent.click(screen.getByText("invalid-b"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save all" }));
    });
    expect(api.patch).not.toHaveBeenCalled();
    expect(screen.getByText(/Some fields need fixing/)).toBeInTheDocument();
    expect(screen.getByTestId("sec-b")).toHaveAttribute("data-open", "true");
  });

  it("keeps the sections open and shows the error when the save fails", async () => {
    vi.mocked(api.patch).mockRejectedValueOnce(new Error("boom"));
    renderContent();
    fireEvent.click(screen.getByRole("button", { name: /Edit all fields/ }));
    fireEvent.click(screen.getByText("draft-a"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save all" }));
    });
    expect(screen.getByText("boom")).toBeInTheDocument();
    expect(screen.getByTestId("sec-a")).toHaveAttribute("data-open", "true");
  });

  it("Cancel closes every section without saving", () => {
    renderContent();
    fireEvent.click(screen.getByRole("button", { name: /Edit all fields/ }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(api.patch).not.toHaveBeenCalled();
    expect(screen.getByTestId("sec-a")).toHaveAttribute("data-open", "false");
    expect(screen.getByTestId("sec-b")).toHaveAttribute("data-open", "false");
  });

  it("is not offered to a viewer who may not edit", () => {
    renderContent(false);
    expect(screen.queryByRole("button", { name: /Edit all fields/ })).not.toBeInTheDocument();
  });

  it("is not offered for a single section, whose own edit button does the same", () => {
    setType(TWO_SECTIONS.slice(0, 1));
    renderContent();
    expect(screen.queryByRole("button", { name: /Edit all fields/ })).not.toBeInTheDocument();
  });
});

describe("CardDetailContent — Overview", () => {
  it("shows the filled fields of folded sections as key facts, and brings them back after Edit all", async () => {
    renderContent();
    const facts = screen.getByTestId("card-key-facts");
    expect(facts).toHaveTextContent("old-b");
    // Section "One" starts open: its field is on screen already.
    expect(facts).not.toHaveTextContent("old-a");
    fireEvent.click(screen.getByRole("button", { name: /Edit all fields/ }));
    expect(screen.queryByTestId("card-key-facts")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: /Edit all fields/ })).toHaveFocus();
  });

  it("does not call the key facts empty when the open section holds them", () => {
    setType([TWO_SECTIONS[0], { section: "Two", fields: [{ key: "z", label: "Z", type: "text" }] }]);
    renderContent();
    expect(screen.getByTestId("card-key-facts")).not.toHaveTextContent("No key facts");
    expect(screen.queryByTestId("key-facts")).not.toBeInTheDocument();
  });

  it("says so when no field of the card is filled", () => {
    setType([
      { section: "One", fields: [{ key: "y", label: "Y", type: "text" }] },
      { section: "Two", fields: [{ key: "z", label: "Z", type: "text" }] },
    ]);
    renderContent();
    expect(screen.getByTestId("card-key-facts")).toHaveTextContent("No key facts filled in yet.");
  });

  it("does not count a section without fields as one to edit", () => {
    setType([TWO_SECTIONS[0], { section: "Bare", fields: [] }]);
    renderContent();
    expect(screen.queryByRole("button", { name: /Edit all fields/ })).not.toBeInTheDocument();
  });
});
