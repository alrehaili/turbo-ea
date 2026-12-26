import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import type { Card, CardType } from "@/types";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));
// jsdom has no layout, so React Flow draws nothing in it: this stands in for the
// canvas and draws each node with the component the chart gave for it.
const flow = vi.hoisted(() => ({
  edges: [] as { source: string; target: string }[],
  setViewport: vi.fn(),
  fitView: vi.fn(),
  zoomIn: vi.fn(),
  zoomOut: vi.fn(),
  getViewport: () => ({ x: 0, y: 0, zoom: 1 }),
}));
vi.mock("@xyflow/react", () => ({
  ReactFlow: ({
    nodes,
    edges,
    nodeTypes,
    children,
  }: {
    nodes: { id: string; type: string; data: unknown }[];
    edges: typeof flow.edges;
    nodeTypes: Record<string, ComponentType<{ data: unknown }>>;
    children: ReactNode;
  }) => {
    flow.edges = edges;
    return (
      <div>
        {nodes.map((n) => {
          const Unit = nodeTypes[n.type];
          return <Unit key={n.id} data={n.data} />;
        })}
        {children}
      </div>
    );
  },
  ReactFlowProvider: ({ children }: { children: ReactNode }) => children,
  Background: () => null,
  Controls: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  ControlButton: (p: object) => <button {...p} />,
  Handle: () => null,
  Position: { Top: "top", Left: "left", Bottom: "bottom" },
  useReactFlow: () => flow,
}));

import { mockApi } from "@/test/apiMock";
import { hookState, withMetamodel } from "@/test/hooks";
import { renderWithProviders } from "@/test/render";
import OrgChartReport from "./OrgChartReport";

const unitType = {
  key: "OrganizationalUnit",
  label: "Organizational Unit",
  is_hidden: false,
  subtypes: [],
  fields_schema: [
    {
      section: "Details",
      fields: [
        {
          key: "unitType",
          label: "Type",
          type: "single_select",
          options: [
            { key: "ministry", label: "Ministry" },
            { key: "department", label: "Department" },
          ],
        },
      ],
    },
  ],
} as unknown as CardType;
const orgType = {
  key: "Organization",
  label: "Organization",
  is_hidden: true,
  subtypes: [{ key: "sector", label: "Sector" }],
  fields_schema: [],
} as unknown as CardType;

const card = (id: string, name: string, extra: Partial<Card> = {}) =>
  ({ id, name, type: "OrganizationalUnit", parent_id: null, attributes: {}, ...extra }) as Card;

beforeEach(() => {
  mockApi.reset();
  hookState.reset();
});

describe("OrgChartReport", () => {
  it("draws the Organizational Unit tree under NORA, with each unit's type", async () => {
    withMetamodel([orgType, unitType]);
    mockApi.on("get", "/cards?type=OrganizationalUnit&page_size=10000", {
      items: [
        card("root", "Demo Ministry", { attributes: { unitType: "ministry" } }),
        card("it", "IT Department", { parent_id: "root", attributes: { unitType: "department" } }),
      ],
    });

    renderWithProviders(<OrgChartReport />);

    expect(await screen.findByRole("link", { name: "Demo Ministry" })).toHaveAttribute(
      "href",
      "/cards/root",
    );
    expect(screen.getByRole("link", { name: "IT Department" })).toBeInTheDocument();
    expect(screen.getByText("Ministry")).toBeInTheDocument();
    expect(screen.getByText("Department")).toBeInTheDocument();
    expect(mockApi.calls.map((c) => c.path)).not.toContain(
      "/cards?type=Organization&page_size=10000",
    );
  });

  it("falls back to Organization cards and their subtypes without NORA", async () => {
    withMetamodel([{ ...orgType, is_hidden: false } as CardType]);
    mockApi.on("get", "/cards?type=Organization&page_size=10000", {
      items: [card("s", "Business Sector", { type: "Organization", subtype: "sector" })],
    });

    renderWithProviders(<OrgChartReport />);

    expect(await screen.findByRole("link", { name: "Business Sector" })).toBeInTheDocument();
    expect(screen.getByText("Sector")).toBeInTheDocument();
  });

  it("says so when there is nothing to draw", async () => {
    withMetamodel([unitType]);
    mockApi.on("get", "/cards?type=OrganizationalUnit&page_size=10000", { items: [] });

    renderWithProviders(<OrgChartReport />);

    expect(await screen.findByText("No organizational units yet.")).toBeInTheDocument();
  });

  it("says the request failed instead of showing an empty chart, and tries again", async () => {
    withMetamodel([unitType]);
    mockApi.fail("get", "/cards?type=OrganizationalUnit&page_size=10000");

    renderWithProviders(<OrgChartReport />);

    expect(await screen.findByText("This report could not be loaded.")).toBeInTheDocument();
    expect(screen.queryByText("No organizational units yet.")).not.toBeInTheDocument();

    mockApi.on("get", "/cards?type=OrganizationalUnit&page_size=10000", { items: [] });
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No organizational units yet.")).toBeInTheDocument();
  });

  it("opens on the chart, and shows the same units as a list", async () => {
    withMetamodel([unitType]);
    mockApi.on("get", "/cards?type=OrganizationalUnit&page_size=10000", {
      items: [
        card("root", "Demo Ministry", { attributes: { unitType: "ministry" } }),
        card("it", "IT Department", { parent_id: "root", attributes: { unitType: "department" } }),
      ],
    });
    renderWithProviders(<OrgChartReport />);
    expect(await screen.findByTestId("org-chart-canvas")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /List/ }));
    expect(screen.queryByTestId("org-chart-canvas")).toBeNull();
    expect(screen.getByRole("link", { name: "IT Department" })).toHaveAttribute("href", "/cards/it");
    expect(screen.getByText("Department")).toBeInTheDocument();
  });

  it("closes and opens a unit, and shows as many levels as asked", async () => {
    withMetamodel([unitType]);
    mockApi.on("get", "/cards?type=OrganizationalUnit&page_size=10000", {
      items: [
        card("root", "Demo Ministry"),
        card("adm", "Administration", { parent_id: "root" }),
        card("dep", "Department A", { parent_id: "adm" }),
      ],
    });
    renderWithProviders(<OrgChartReport />);
    expect(await screen.findByText("Department A")).toBeInTheDocument();
    // Else the canvas swallows every click on a unit.
    expect(getComputedStyle(screen.getByText("Department A").closest(".MuiPaper-root")!).pointerEvents).toBe("all");
    expect(flow.edges.map((e) => `${e.source}>${e.target}`)).toEqual(["root>adm", "adm>dep"]);

    fireEvent.click(screen.getByRole("button", { name: "Hide the units under Administration" }));
    await waitFor(() => expect(screen.queryByText("Department A")).toBeNull());
    expect(screen.getByLabelText("Levels shown")).toHaveTextContent("Custom");
    const closed = screen.getByRole("button", { name: "Show the 1 units under Administration" });
    expect(closed).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(closed);
    expect(await screen.findByText("Department A")).toBeInTheDocument();

    fireEvent.mouseDown(screen.getByLabelText("Levels shown"));
    fireEvent.click(await screen.findByRole("option", { name: "1" }));
    await waitFor(() => expect(screen.queryByText("Administration")).toBeNull());
    expect(screen.getByText("Demo Ministry")).toBeInTheDocument();
    await waitFor(() => expect(flow.fitView).toHaveBeenCalled());

    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(flow.zoomIn).toHaveBeenCalledOnce();
    expect(flow.zoomOut).toHaveBeenCalledOnce();
  });
});
