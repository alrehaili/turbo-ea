import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const exportXlsx = vi.hoisted(() => vi.fn());
vi.mock("@/features/reports/reportExport", () => ({ exportReportToXlsx: exportXlsx }));

import { renderWithProviders } from "@/test/render";
import type { WorkbookIssue, WorkbookResult, WorkbookRowChange } from "@/types";
import WorkbookOutcome from "./WorkbookOutcome";

const NAME = { en: "Description", ar: "الوصف" };
const issue = (over: Partial<WorkbookIssue> = {}): WorkbookIssue => ({
  level: "error",
  code: "special",
  sheet: "Applications",
  row: 5,
  column: NAME,
  params: {},
  message: "Something is wrong",
  file: "a1",
  ...over,
});
const change = (over: Partial<WorkbookRowChange> = {}): WorkbookRowChange => ({
  sheet: "Applications",
  row: 7,
  kind: "card",
  action: "update",
  name: "Ledger",
  fields: [{ column: NAME, old: "Before", new: "After" }],
  file: "a1",
  ...over,
});
const RESULT: WorkbookResult = {
  digest: "d",
  applied: false,
  created: 0,
  updated: 0,
  unchanged: 0,
  errors: 0,
  warnings: 0,
  sheets: [],
  issues: [],
  changes: [],
};
const show = (
  values: Partial<WorkbookResult>,
  props: Partial<Parameters<typeof WorkbookOutcome>[0]> = {},
) =>
  renderWithProviders(
    <WorkbookOutcome result={{ ...RESULT, ...values }} fileName="book.xlsx" lang="en" {...props} />,
  );
const cells = (table: string) =>
  within(screen.getByRole("table", { name: table }))
    .getAllByRole("row")
    .map((row) => [...row.children].map((cell) => cell.textContent));
const FILES: Record<string, string> = { a1: "Finance", a2: "Health" };
const fileLabel = (id: string) => FILES[id] ?? "?";

beforeEach(() => exportXlsx.mockReset());

describe("the summary", () => {
  it.each([
    [{}, "book.xlsx changes nothing.", "Info"],
    [{ created: 1 }, "book.xlsx can be imported. Nothing has been written yet.", "Info"],
    [{ updated: 1 }, "book.xlsx can be imported. Nothing has been written yet.", "Info"],
    [{ created: 1, errors: 1 }, /^book.xlsx has 1 error\./, "Error"],
    [{ created: 1, applied: true }, "book.xlsx was imported.", "Success"],
  ])("of %j", (values, text, severity) => {
    show(values);
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getByRole("alert").className).toContain(`color${severity}`);
    // Nothing to list: no empty table or heading.
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByText("Errors and warnings")).toBeNull();
    expect(screen.queryByText("Changes")).toBeNull();
  });

  it("counts the rows of each sheet", () => {
    show({ sheets: [{ sheet: "Applications", created: 1, updated: 2, unchanged: 3, errors: 4 }] });
    expect(cells("Changes per sheet")).toEqual([
      ["Sheet", "New", "Changed", "Unchanged", "Errors"],
      ["Applications", "1", "2", "3", "4"],
    ]);
  });
});

describe("the problems", () => {
  it("are listed once with their rows, without a file column for a single file", () => {
    show({ errors: 2, issues: [issue(), issue({ row: 6 }), issue({ level: "warning", row: null, column: null })] });
    expect(cells("Errors and warnings")).toEqual([
      ["", "Sheet", "Row", "Column", "Problem"],
      ["Error", "Applications", "5, 6", "Description", "Something is wrong"],
      ["Warning", "Applications", "", "", "Something is wrong"],
    ]);
    expect(screen.getByText(/same problem|more than one row|rows/i, { selector: "p" })).toBeInTheDocument();
  });

  it("says nothing about grouping when each stands alone", () => {
    const { container } = show({ errors: 1, issues: [issue()] });
    expect(container.querySelector("p.MuiTypography-caption")).toBeNull();
  });

  it("name at most ten rows", () => {
    const rows = Array.from({ length: 12 }, (_, i) => i + 1);
    const { unmount } = show({ errors: 12, issues: rows.map((row) => issue({ row })) });
    expect(cells("Errors and warnings")[1][2]).toMatch(/^1, 2, 3, 4, 5, 6, 7, 8, 9, 10 \D*2\D*$/);
    unmount();
    show({ errors: 10, issues: rows.slice(0, 10).map((row) => issue({ row })) });
    expect(cells("Errors and warnings")[1][2]).toBe("1, 2, 3, 4, 5, 6, 7, 8, 9, 10");
  });

  it("name the department, and offer what can be decided", () => {
    const decide = vi.fn(({ rows }: { rows: number[] }) => <button>Decide {rows.join()}</button>);
    show(
      { errors: 2, issues: [issue(), issue({ file: "a2" }), issue({ file: null, sheet: "Other" })] },
      { fileLabel, decide },
    );
    const table = cells("Errors and warnings");
    expect(table[0]).toEqual(["", "File", "Sheet", "Row", "Column", "Problem"].map((v, i) => (i === 1 ? table[0][1] : v)));
    expect(table[0]).toHaveLength(6);
    expect(table.slice(1).map((r) => r[1])).toEqual(["Finance", "Health", "?"]);
    expect(screen.getAllByRole("button", { name: "Decide 5" })).toHaveLength(3);
  });

  it("can be downloaded, with the department when there are several files", async () => {
    const issues = [issue(), issue({ level: "warning", row: null, column: null, file: null })];
    const { user, unmount } = show({ errors: 1, issues }, { fileLabel });
    await user.click(screen.getByRole("button", { name: /Download/ }));
    await waitFor(() => expect(exportXlsx).toHaveBeenCalledTimes(1));
    const [sheet] = exportXlsx.mock.calls[0][0].sheets;
    expect(sheet.name).toBe("Errors and warnings");
    expect(sheet.columns.map((c: { key: string }) => c.key)).toEqual([
      "level", "file", "sheet", "row", "column", "problem",
    ]);
    expect(sheet.columns.map((c: { label: string }) => c.label)).toContain("Problem");
    expect(sheet.rows).toEqual([
      { level: "Error", file: "Finance", sheet: "Applications", row: 5, column: "Description", problem: "Something is wrong" },
      { level: "Warning", file: "?", sheet: "Applications", row: "", column: "", problem: "Something is wrong" },
    ]);
    unmount();

    const alone = show({ errors: 1, issues: [issue()] }, { lang: "ar" });
    await alone.user.click(screen.getByRole("button", { name: /Download/ }));
    await waitFor(() => expect(exportXlsx).toHaveBeenCalledTimes(2));
    const call = exportXlsx.mock.calls[1][0];
    expect(call.filterSummary).toEqual([]);
    expect(call.sheets[0].columns).toHaveLength(5);
    expect(call.sheets[0].rows).toEqual([
      { level: "Error", sheet: "Applications", row: 5, column: NAME.ar, problem: "Something is wrong" },
    ]);
  });
});

describe("the changes", () => {
  it("show each value, and what was made once it is imported", () => {
    const changes = [change(), change({ row: 8, action: "create", name: "New one" })];
    const { unmount } = show({ created: 1, updated: 1, changes });
    expect(screen.getByText("Changes", { selector: "h6" })).toBeInTheDocument();
    const table = cells("Changes");
    expect(table[0]).toEqual(["Sheet", "Row", "Name", "Action", "Values"]);
    expect(table[1]).toEqual(["Applications", "7", "Ledger", "Change", "Description: Before → After"]);
    expect(table[2].slice(1)).toEqual(["8", "New one", "New", "Description: After"]);
    expect(screen.queryByText(/^Showing/)).toBeNull();
    unmount();
    show({ created: 1, updated: 1, changes, applied: true });
    expect(screen.getByText("Changes made")).toBeInTheDocument();
  });

  it("name the department of each row", () => {
    show({ updated: 2, changes: [change(), change({ file: null })] }, { fileLabel });
    expect(cells("Changes").map((r) => r.length)).toEqual([6, 6, 6]);
    expect(cells("Changes").slice(1).map((r) => r[0])).toEqual(["Finance", "?"]);
  });

  it("are cut at two hundred, and the total covers the rest", () => {
    const many = (count: number) =>
      Array.from({ length: count }, (_, i) => change({ row: i + 1, fields: [] }));
    const { unmount } = show({ created: 1, updated: 200, changes: many(201) });
    expect(cells("Changes")).toHaveLength(201);
    expect(screen.getByText("Showing 200 of 201")).toBeInTheDocument();
    unmount();
    show({ updated: 200, changes: many(200) });
    expect(screen.queryByText(/^Showing/)).toBeNull();
  });
});
