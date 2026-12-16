/**
 * Data Model Designer — the workspace route.
 *
 * Semantics come from the server's command API; the canvas is a React Flow
 * projection of (semantic content + one view's layout). Layout edits go to the
 * view endpoint and never touch semantics; every semantic edit is a command
 * carrying ``expected_revision`` and an idempotency key, and its server-built
 * inverse feeds undo.
 *
 * This file is the shell: it opens the model session (``useModelSession``) and
 * picks the body for the model's kind. Every kind uses the ERD body
 * (``erd/ErdWorkspaceBody``) until the Level 1 conceptual body exists.
 */
import { useParams } from "react-router";
import { ReactFlowProvider } from "@xyflow/react";
import ErdWorkspaceBody from "./erd/ErdWorkspaceBody";
import { useModelSession } from "./workspace/useModelSession";

function Workspace({ modelId }: { modelId: string }) {
  const session = useModelSession(modelId);
  return <ErdWorkspaceBody session={session} />;
}

export default function DataModelWorkspace() {
  const { id } = useParams<{ id: string }>();
  if (!id) return null;
  return (
    <ReactFlowProvider>
      <Workspace key={id} modelId={id} />
    </ReactFlowProvider>
  );
}
