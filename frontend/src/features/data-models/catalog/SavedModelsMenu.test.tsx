import { expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import type { DmModelSummary } from "@/types";

const saved = vi.hoisted(() => ({ models: [] as unknown[] }));
vi.mock("@/hooks/useApiQuery", () => ({ useApiQuery: () => ({ data: saved.models, loading: false, error: null }) }));

import SavedModelsMenu, { savedFrom } from "./SavedModelsMenu";

const model = (id: string, connection: string, schema: string) =>
  ({ id, name: `Model ${id}`, source: { connection, service: "svc", database: "db", schema, fetched_at: null } }) as unknown as DmModelSummary;
const models = [model("a", "Demo", "app"), model("b", "Demo", "other"), model("c", "Elsewhere", "app"), { id: "d", name: "Designed" } as DmModelSummary];

it("finds only the models read from this connection and schema", () => {
  expect(savedFrom(models, "Demo", "svc.db.app").map((m) => m.id)).toEqual(["a"]);
});

it("links to the saved model, and stays away when there is none", async () => {
  saved.models = models;
  const { unmount } = render(<MemoryRouter><SavedModelsMenu connection="Demo" schemaFqn="svc.db.app" /></MemoryRouter>);
  await userEvent.click(screen.getByRole("button"));
  expect(screen.getByRole("menuitem", { name: "Model a" })).toHaveAttribute("href", "/data-models/a");
  unmount();
  render(<MemoryRouter><SavedModelsMenu connection="Demo" schemaFqn="svc.db.none" /></MemoryRouter>);
  expect(screen.queryByRole("button")).toBeNull();
});
