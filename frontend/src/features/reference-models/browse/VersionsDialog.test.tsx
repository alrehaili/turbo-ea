import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));

import { mockApi } from "@/test/apiMock";
import { renderWithProviders } from "@/test/render";
import type { ReferenceModel } from "@/types";
import VersionsDialog from "./VersionsDialog";

const MODEL = { id: "m1", name: "نموذج Business" } as unknown as ReferenceModel;
const VERSION = {
  id: "v1",
  model_id: "m1",
  version: "1.0",
  change_summary: "First",
  item_count: 2,
  published_by: null,
  published_at: null,
  created_at: null,
};
const DIFF_PATH = "/reference-models/m1/versions/v1/diff?against=current";
const row = (code: string, name: string) => ({ code, name });

beforeEach(() => {
  mockApi.reset();
  mockApi.on("get", "/reference-models/m1/versions", { versions: [VERSION] });
});

async function compare() {
  const { user } = renderWithProviders(<VersionsDialog open model={MODEL} onClose={() => {}} />);
  expect(await screen.findByText("First")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Compare" }));
}

describe("VersionsDialog", () => {
  it("names each added, removed and changed item by its one name", async () => {
    mockApi.on("get", DIFF_PATH, {
      base: { version_id: "v1", version: "1.0" },
      against: "current",
      diff: {
        added: [row("A1", "خدمات New")],
        removed: [row("R1", "Old item")],
        changed: [
          { code: "C1", fields: ["name", "parent"], before: row("C1", "Before"), after: row("C1", "After") },
        ],
        unchanged: 4,
        counts: { added: 1, removed: 1, changed: 1, unchanged: 4 },
      },
    });
    await compare();
    expect(await screen.findByText("خدمات New")).toBeInTheDocument();
    expect(screen.getByText("Old item")).toBeInTheDocument();
    expect(screen.getByText(/^After/)).toBeInTheDocument();
    expect(screen.queryByText(/Before/)).not.toBeInTheDocument();
    expect(screen.getByText(/name, parent/)).toBeInTheDocument();
    expect(screen.getByText("نموذج Business")).toBeInTheDocument();
    for (const count of ["1 added", "1 removed", "1 changed", "4 unchanged"]) {
      expect(screen.getByText(count)).toBeInTheDocument();
    }
    expect(screen.queryByText("The two versions are identical.")).not.toBeInTheDocument();
  });

  it("says when nothing changed", async () => {
    mockApi.on("get", DIFF_PATH, {
      base: { version_id: "v1", version: "1.0" },
      against: "current",
      diff: {
        added: [],
        removed: [],
        changed: [],
        unchanged: 2,
        counts: { added: 0, removed: 0, changed: 0, unchanged: 2 },
      },
    });
    await compare();
    expect(await screen.findByText("The two versions are identical.")).toBeInTheDocument();
  });
});
