/** Where one element stands: only recorded links, each opening its element. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import type { DmTraceCell } from "@/types";

const query = vi.hoisted(() => ({ data: null as unknown, path: undefined as string | null | undefined }));
vi.mock("@/hooks/useApiQuery", () => ({
  useApiQuery: (path: string | null) => {
    query.path = path;
    return { data: query.data, loading: false, error: null };
  },
}));

import TraceabilityChain from "./TraceabilityChain";

const cell = (model: string, id: string, name: string, over: Partial<DmTraceCell> = {}): DmTraceCell => ({
  model: { id: model, name: `Model ${model}`, state: "none" },
  entity_id: id,
  name,
  pinned_revision: null,
  latest_revision: null,
  issue: null,
  ...over,
});

const show = (modelId?: string) =>
  render(
    <MemoryRouter>
      <TraceabilityChain modelId={modelId} revision={1} kind="logical" entityId="cust" entityName="Customer" cards={[{ id: "k", name: "Customer data" }]} />
    </MemoryRouter>,
  );

beforeEach(() => {
  query.data = {
    rows: [
      { conceptual: cell("c", "party", "Party", { pinned_revision: 2 }), logical: cell("m", "cust", "Customer"), physical: cell("p", "t1", "CUSTOMER", { namespace: "crm" }) },
      { conceptual: cell("c", "party", "Party", { pinned_revision: 2 }), logical: cell("m", "cust", "Customer"), physical: cell("p", "t2", "CLIENT") },
      { conceptual: null, logical: cell("m", "other", "Other"), physical: cell("p", "t3", "OTHER") },
    ],
    total: 3,
    truncated: false,
  };
});

describe("TraceabilityChain", () => {
  it("runs from the inventory to the tables, for this element only", () => {
    show("m");
    expect(query.path).toBe("/data-models/m/trace");
    const steps = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(steps).toHaveLength(4);
    expect(within(steps[0]).getByRole("link", { name: "Customer data" })).toHaveAttribute("href", "/cards/k");
    // Two rows share the concept: it is shown once, at its pinned revision.
    expect(within(steps[1]).getByRole("link", { name: "Party" })).toHaveAttribute("href", "/data-models/c/revisions/2");
    expect(steps[2]).toHaveAttribute("aria-current", "step");
    expect(steps[2]).toHaveTextContent("Customer · this element");
    expect(within(steps[3]).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      "/data-models/p?entity=t1",
      "/data-models/p?entity=t2",
    ]);
    expect(within(steps[3]).getByRole("link", { name: "crm.CUSTOMER" })).toBeInTheDocument();
    expect(screen.queryByText("OTHER")).toBeNull();
  });

  it("says so where nothing is linked, and reads nothing without a model", () => {
    query.data = null;
    show();
    expect(query.path).toBeNull();
    expect(screen.getAllByText("Nothing linked")).toHaveLength(2);
  });
});
