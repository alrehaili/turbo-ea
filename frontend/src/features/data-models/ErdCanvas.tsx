/**
 * The ERD canvas: a React Flow host with the Data Model Designer's node and
 * edge types, background, controls and minimap. Shared by the model workspace
 * (`DataModelWorkspace`) and the read-only catalog explorer, which differ only
 * in the props they pass — what may be dragged, connected or clicked.
 */
import type { ReactNode } from "react";
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  type EdgeTypes,
  type MiniMapProps,
  type NodeTypes,
  type ReactFlowProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useTheme } from "@mui/material/styles";
import CrowsFootEdge from "./CrowsFootEdge";
import EntityNode from "./EntityNode";

export const ERD_NODE_TYPES: NodeTypes = { dmEntity: EntityNode };
export const ERD_EDGE_TYPES: EdgeTypes = { dmRelationship: CrowsFootEdge };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ErdCanvasProps = ReactFlowProps<any, any> & {
  children?: ReactNode;
  /** Draw React Flow's zoom controls (default true). */
  showControls?: boolean;
  /** Draw the minimap (default true). */
  showMiniMap?: boolean;
  /** Size, position and colours of the minimap, when it is drawn. */
  miniMapProps?: MiniMapProps;
};

export default function ErdCanvas({
  nodeTypes = ERD_NODE_TYPES,
  edgeTypes = ERD_EDGE_TYPES,
  children,
  showControls = true,
  showMiniMap = true,
  miniMapProps,
  ...rest
}: ErdCanvasProps) {
  const theme = useTheme();
  return (
    <ReactFlow
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      onlyRenderVisibleElements
      minZoom={0.1}
      // React Flow draws its own controls, minimap and dots: without this they stay white in the dark theme.
      colorMode={theme.palette.mode}
      fitView
      {...rest}
    >
      <Background />
      {showControls && <Controls />}
      {showMiniMap && <MiniMap pannable zoomable {...miniMapProps} />}
      {children}
    </ReactFlow>
  );
}
