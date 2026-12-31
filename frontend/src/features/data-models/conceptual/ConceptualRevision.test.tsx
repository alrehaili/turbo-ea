import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { dmContent } from "@/test/fixtures/dataModel";
import type { DmPublishedRevision } from "@/types";
import "@/i18n";

const state = vi.hoisted(() => ({ revision: null as DmPublishedRevision | null }));
vi.mock("@/hooks/useApiQuery", () => ({ useApiQuery: () => ({ data: state.revision, loading: false, error: null }) }));
vi.mock("../ErdCanvas", () => ({
  ERD_NODE_TYPES: {}, ERD_EDGE_TYPES: {},
  default: (props: { nodes: { id: string; draggable: boolean; position: { x: number; y: number }; data: { readOnly: boolean } }[]; nodesDraggable: boolean; deleteKeyCode: unknown }) => <div data-testid="snapshot" data-draggable={String(props.nodesDraggable)} data-delete={String(props.deleteKeyCode)}>{props.nodes.map((n) => <span key={n.id} data-testid={n.id} data-at={`${n.position.x},${n.position.y}`} data-readonly={String(n.data.readOnly)}>{n.id}</span>)}</div>,
}));
import ConceptualRevision from "./ConceptualRevision";
import { conceptualLayout } from "./conceptualLayout";

beforeEach(() => {
  state.revision = { number: 2, source_revision: 3, published_at: "2026-12-17", published_by_name: "Reviewer", semantic: dmContent(), views: [
    { id: "v1", name: "Main snapshot", elements: { ord: { x: 0, y: 0, collapsed: false } }, view_revision: 1 },
    { id: "v2", name: "Empty snapshot", elements: {}, view_revision: 1 },
  ] };
});
describe("published revision viewer", () => {
  it("arranges a conceptual revision nobody placed, and keeps a captured layout as it was", async () => {
    state.revision!.semantic.kind = "conceptual";
    render(<MemoryRouter initialEntries={["/data-models/m1/revisions/2"]}><Routes><Route path="/data-models/:id/revisions/:number" element={<ConceptualRevision />} /></Routes></MemoryRouter>);
    expect(screen.getByTestId("ord")).toHaveAttribute("data-at", "0,0");
    const { ord, ...others } = conceptualLayout(state.revision!.semantic, true);
    await userEvent.click(screen.getByRole("combobox", { name: "Captured view" }));
    await userEvent.click(screen.getByRole("option", { name: "Empty snapshot" }));
    expect(screen.getByTestId("ord")).toHaveAttribute("data-at", `${ord.x},${ord.y}`);
    for (const [id, at] of Object.entries(others)) expect(screen.getByTestId(id)).toHaveAttribute("data-at", `${at.x},${at.y}`);
  });

  for (const kind of ["logical", "physical"] as const) it(`renders immutable ${kind} snapshots and switches captured views`, async () => {
    state.revision!.semantic.kind = kind;
    render(<MemoryRouter initialEntries={["/data-models/m1/revisions/2"]}><Routes><Route path="/data-models/:id/revisions/:number" element={<ConceptualRevision />} /></Routes></MemoryRouter>);
    expect(screen.getByTestId("snapshot")).toHaveAttribute("data-draggable", "false");
    expect(screen.getByTestId("snapshot")).toHaveAttribute("data-delete", "null");
    expect(screen.getByTestId("ord")).toHaveAttribute("data-readonly", "true");
    await userEvent.click(screen.getByRole("combobox", { name: "Captured view" }));
    await userEvent.click(screen.getByRole("option", { name: "Empty snapshot" }));
    expect(screen.queryByTestId("ord")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to working draft" })).toHaveAttribute("href", "/data-models/m1");
  });
});
