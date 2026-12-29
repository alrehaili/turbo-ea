import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));

import { mockApi } from "@/test/apiMock";
import { renderWithProviders } from "@/test/render";
import type { CollectionAssignment, WorkbookIssue, WorkbookResult } from "@/types";
import JointImportDialog from "./JointImportDialog";

const PREVIEW = "/data-collection/rounds/r1/preview";
const IMPORT = "/data-collection/rounds/r1/import";
const assignment = (id: string, name: string) =>
  ({ id, unit: { id: `u-${id}`, name }, status: "returned" }) as CollectionAssignment;
const BOTH = [assignment("a1", "Finance"), assignment("a2", "Health")];
const result = (over: Partial<WorkbookResult> = {}): WorkbookResult => ({
  digest: "d1",
  applied: false,
  created: 1,
  updated: 1,
  unchanged: 0,
  errors: 0,
  warnings: 0,
  sheets: [],
  issues: [],
  changes: [],
  ...over,
});
const problem = (code: string, row: number | null, over: Partial<WorkbookIssue> = {}): WorkbookIssue => ({
  level: "error",
  code,
  sheet: "Applications",
  row,
  column: null,
  params: { name: `Card ${row}`, sheet: "Applications (Health)", other: 3, id: "c" },
  message: "Told by the server",
  file: "a1",
  ...over,
});
const place = (row: number, action: string, file = "a1") => ({
  assignment_id: file,
  sheet: "Applications",
  row,
  action,
});
const show = (assignments = BOTH) => {
  const onClose = vi.fn();
  const onImported = vi.fn();
  const view = renderWithProviders(
    <JointImportDialog roundId="r1" assignments={assignments} onClose={onClose} onImported={onImported} />,
  );
  return { ...view, onClose, onImported };
};
const button = (name: string | RegExp) => screen.findByRole("button", { name });
const absent = (name: string | RegExp) => expect(screen.queryByRole("button", { name })).toBeNull();
const bodies = (path: string) => mockApi.callsOf("post", path).map((c) => c.body as Record<string, unknown>);
const line = (text: string) => screen.getByText(new RegExp(text), { selector: "td" }).closest("tr") as HTMLElement;

beforeEach(() => mockApi.reset());

describe("a check without problems", () => {
  it("runs once on its own, and offers to import what it found", async () => {
    mockApi.on("post", PREVIEW, result());
    mockApi.on("post", IMPORT, result({ applied: true }));
    const { user, onClose, onImported } = show();
    expect(screen.getByRole("status")).toHaveTextContent("Comparing the workbook");
    expect(screen.getByText("Import 2 returned files")).toBeInTheDocument();
    const go = await button("Import 2 changes");
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByText(/^2 files can be imported/)).toBeInTheDocument();
    expect(bodies(PREVIEW)).toEqual([{ assignment_ids: ["a1", "a2"], lang: "en", decisions: [] }]);
    absent("Check again");
    absent("All are the same");
    absent("Undo all decisions");
    await user.click(go);
    const close = await button("Close");
    expect(bodies(IMPORT)[0]).toMatchObject({ digest: "d1", decisions: [] });
    expect(onImported).toHaveBeenCalledTimes(1);
    absent(/^Import/);
    absent("Cancel");
    await user.click(close);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("names the department when there is only one", async () => {
    mockApi.on("post", PREVIEW, result());
    show([BOTH[0]]);
    expect(await screen.findByText(/^Finance can be imported/)).toBeInTheDocument();
    expect(screen.getByText("Import 1 returned file")).toBeInTheDocument();
  });

  it("cannot be closed while it works", async () => {
    let finish: (value: WorkbookResult) => void = () => undefined;
    mockApi.on("post", PREVIEW, () => new Promise<WorkbookResult>((resolve) => (finish = resolve)));
    const { user, onClose } = show();
    expect(await button("Cancel")).toBeDisabled();
    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    finish(result());
    await waitFor(() => expect(screen.getByRole("button", { name: "Cancel" })).toBeEnabled());
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("a problem that needs a decision", () => {
  it("offers what fits it", async () => {
    mockApi.on(
      "post",
      PREVIEW,
      result({
        errors: 4,
        issues: [
          problem("card_exists", 3),
          problem("card_in_other_file", 4),
          problem("row_conflict", 5),
          problem("special", 6, { message: "Broken" }),
          problem("card_exists", 7, { file: null, params: { name: "No file", id: "c" } }),
          problem("card_exists", 8, { level: "warning", params: { name: "Only a hint", id: "c" } }),
        ],
      }),
    );
    show();
    expect(await screen.findByText(/^4 rows need a decision/)).toBeInTheDocument();
    const offered = screen
      .getAllByRole("row")
      .map((row) => within(row).queryAllByRole("button").map((b) => b.textContent))
      .filter((names) => names.length > 0);
    expect(offered).toEqual([["The same one", "Leave out"], ["The same one", "Leave out"], ["Leave out"]]);
    expect(screen.getByRole("button", { name: "Import" })).toBeDisabled();
    expect(within(line("Broken")).queryByRole("button")).toBeNull();
    expect(line("Broken")).toHaveTextContent("Finance");
  });

  it("is checked again before the import, and can be taken back", async () => {
    mockApi.on("post", PREVIEW, (_path: string, body: unknown) =>
      (body as { decisions: unknown[] }).decisions.length > 0
        ? result({ digest: "d2" })
        : result({ errors: 1, issues: [problem("card_exists", 3)] }),
    );
    const { user } = show();
    const same = await button("The same one");
    expect(same).toHaveAttribute("aria-pressed", "false");
    await user.click(same);
    expect(await button("The same one")).toHaveAttribute("aria-pressed", "true");
    expect(await button("Leave out")).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("1 row decided")).toBeInTheDocument();
    // What is on screen was not checked with this decision.
    absent(/^Import/);

    await user.click(await button("The same one"));
    expect(screen.queryByText("1 row decided")).toBeNull();
    await user.click(await button("Leave out"));
    await user.click(await button("Check again"));
    expect(await button("Import 2 changes")).toBeEnabled();
    expect(bodies(PREVIEW)[1].decisions).toEqual([place(3, "leave_out")]);
    absent("Check again");

    await user.click(await button("Undo all decisions"));
    await user.click(await button("Check again"));
    expect(await button("The same one")).toHaveAttribute("aria-pressed", "false");
    expect(bodies(PREVIEW)[2].decisions).toEqual([]);
  });

  it("can be decided for all rows at once, where the choice fits", async () => {
    mockApi.on(
      "post",
      PREVIEW,
      result({
        errors: 3,
        issues: [
          problem("card_exists", 3),
          problem("relationship_exists", 4, { file: "a2" }),
          problem("row_conflict", 5),
          problem("card_exists", null),
        ],
      }),
    );
    const { user } = show();
    await user.click(await button("All are the same"));
    expect(screen.getByText("2 rows decided")).toBeInTheDocument();
    await user.click(await button("Check again"));
    await waitFor(() => expect(bodies(PREVIEW)).toHaveLength(2));
    expect(bodies(PREVIEW)[1].decisions).toEqual([place(3, "same"), place(4, "same", "a2")]);

    await user.click(await button("Leave all out"));
    expect(screen.getByText("3 rows decided")).toBeInTheDocument();
    await user.click(await button("Check again"));
    await waitFor(() => expect(bodies(PREVIEW)).toHaveLength(3));
    expect(bodies(PREVIEW)[2].decisions).toEqual([
      place(3, "leave_out"),
      place(4, "leave_out", "a2"),
      place(5, "leave_out"),
    ]);
  });

  it("is decided for every row with the same problem", async () => {
    const same = { params: { name: "Ledger", id: "c" } };
    mockApi.on(
      "post",
      PREVIEW,
      result({ errors: 2, issues: [problem("card_exists", 3, same), problem("card_exists", 9, same)] }),
    );
    const { user } = show();
    await user.click(await button("The same one"));
    expect(screen.getByText("2 rows decided")).toBeInTheDocument();
  });
});

describe("what can go wrong", () => {
  it("says why the check failed, and tries again", async () => {
    mockApi.fail("post", PREVIEW, 409, { code: "not_returned" });
    const { user } = show();
    const again = await button("Check again");
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Import" })).toBeDisabled();
    mockApi.on("post", PREVIEW, result({ created: 0, updated: 0 }));
    await user.click(again);
    expect(await button("Confirm without changes")).toBeEnabled();
    expect(screen.queryByText(/only returned/i)).toBeNull();
  });

  it("shows the new preview when the inventory changed meanwhile", async () => {
    mockApi.on("post", PREVIEW, result());
    mockApi.on("post", IMPORT, result({ digest: "d2", updated: 4 }));
    const { user, onImported } = show();
    await user.click(await button("Import 2 changes"));
    expect(await screen.findByText(/Nothing was imported, because the inventory changed/)).toBeInTheDocument();
    expect(onImported).not.toHaveBeenCalled();
    mockApi.on("post", IMPORT, result({ applied: true }));
    await user.click(await button("Import 5 changes"));
    await waitFor(() => expect(onImported).toHaveBeenCalledTimes(1));
    expect(bodies(IMPORT)[1].digest).toBe("d2");
    expect(screen.queryByText(/Nothing was imported/)).toBeNull();
  });

  it("keeps the preview when the import is refused", async () => {
    mockApi.on("post", PREVIEW, result());
    mockApi.on("post", IMPORT, () => Promise.reject(new Error("No answer")));
    const { user, onImported } = show();
    await user.click(await button("Import 2 changes"));
    expect(await screen.findByText("No answer")).toBeInTheDocument();
    expect(await button("Import 2 changes")).toBeEnabled();
    expect(onImported).not.toHaveBeenCalled();
  });
});
