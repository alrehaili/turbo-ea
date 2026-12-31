/**
 * ErdCanvas — the React Flow host shared by the model workspace and the
 * read-only catalog explorer. React Flow is replaced by a probe that records
 * the props it is given, so the defaults and the pass-through are pinned.
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const seen: Record<string, unknown>[] = [];
vi.mock("@xyflow/react", () => ({
  ReactFlow: (props: Record<string, unknown> & { children?: React.ReactNode }) => {
    seen.push(props);
    return <div data-testid="flow">{props.children}</div>;
  },
  Background: () => <div data-testid="bg" />,
  Controls: () => <div data-testid="controls" />,
  MiniMap: (p: { pannable?: boolean; zoomable?: boolean }) => (
    <div data-testid="minimap" data-pannable={String(p.pannable)} data-zoomable={String(p.zoomable)} />
  ),
}));
vi.mock("./EntityNode", () => ({ default: () => null }));
vi.mock("./CrowsFootEdge", () => ({ default: () => null }));

import ErdCanvas, { ERD_EDGE_TYPES, ERD_NODE_TYPES } from "./ErdCanvas";

describe("ErdCanvas", () => {
  it("draws background, controls and a pannable, zoomable minimap with the ERD defaults", () => {
    seen.length = 0;
    render(<ErdCanvas nodes={[]} edges={[]} />);
    expect(screen.getByTestId("bg")).toBeInTheDocument();
    expect(screen.getByTestId("controls")).toBeInTheDocument();
    const mini = screen.getByTestId("minimap");
    expect(mini).toHaveAttribute("data-pannable", "true");
    expect(mini).toHaveAttribute("data-zoomable", "true");
    const props = seen.at(-1)!;
    expect(props.nodeTypes).toBe(ERD_NODE_TYPES);
    expect(props.edgeTypes).toBe(ERD_EDGE_TYPES);
    expect(Object.keys(ERD_NODE_TYPES)).toEqual(["dmEntity"]);
    expect(Object.keys(ERD_EDGE_TYPES)).toEqual(["dmRelationship"]);
    expect(props.minZoom).toBe(0.1);
    // React Flow's own controls and minimap follow the app's theme.
    expect(props.colorMode).toBe("light");
    expect(props.onlyRenderVisibleElements).toBe(true);
    expect(props.fitView).toBe(true);
  });

  it("passes every other prop through and lets a caller swap node and edge types", () => {
    seen.length = 0;
    const onNodeClick = vi.fn();
    const nodeTypes = { other: () => null };
    render(
      <ErdCanvas nodes={[]} edges={[]} nodeTypes={nodeTypes} nodesDraggable={false} onNodeClick={onNodeClick}>
        <span data-testid="extra" />
      </ErdCanvas>,
    );
    const props = seen.at(-1)!;
    expect(props.nodeTypes).toBe(nodeTypes);
    expect(props.edgeTypes).toBe(ERD_EDGE_TYPES);
    expect(props.nodesDraggable).toBe(false);
    expect(props.onNodeClick).toBe(onNodeClick);
    expect(screen.getByTestId("extra")).toBeInTheDocument();
  });

  it("leaves out the controls and the minimap when asked, and keeps them out of React Flow's props", () => {
    seen.length = 0;
    render(<ErdCanvas nodes={[]} edges={[]} showControls={false} showMiniMap={false} />);
    expect(screen.queryByTestId("controls")).toBeNull();
    expect(screen.queryByTestId("minimap")).toBeNull();
    expect(screen.getByTestId("bg")).toBeInTheDocument();
    const props = seen.at(-1)!;
    expect(props).not.toHaveProperty("showControls");
    expect(props).not.toHaveProperty("showMiniMap");
  });
});
