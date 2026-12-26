import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
const saveBlob = vi.hoisted(() => vi.fn());
vi.mock("@/lib/fileDownload", async (actual) => ({ ...(await actual<object>()), saveBlob }));

import i18n from "@/i18n";
import { mockApi } from "@/test/apiMock";
import { named, press, tables } from "@/test/govorgReports";
import { renderWithProviders } from "@/test/render";
import type { WorkbookIssue, WorkbookResult } from "@/types";
import { changeText, collectorFileName, groupIssues, issueText, toggleDomain, workbookLanguage } from "./govorgWorkbook";
import GovorgWorkbookDialog from "./GovorgWorkbookDialog";

const say = (key: string, o?: Record<string, unknown>) => String(i18n.t(`inventory:workbook.${key}`, o));
const column = { en: "Name", ar: "الاسم" };
const issue = (change: Partial<WorkbookIssue>): WorkbookIssue => ({ level: "error", code: "refused", sheet: "Vision", row: 4, column, params: {}, message: null, ...change });
const RESULT: WorkbookResult = {
  applied: false,
  digest: "d1",
  created: 1,
  updated: 1,
  unchanged: 5,
  errors: 0,
  warnings: 0,
  sheets: [{ sheet: "Vision", created: 1, updated: 1, unchanged: 5, errors: 0 }],
  changes: [
    { sheet: "Vision", row: 4, kind: "card", action: "update", name: "Serve", fields: [{ column, old: "Serve", new: null }] },
    { sheet: "Vision", row: 5, kind: "card", action: "create", name: "Lead", fields: [{ column, old: null, new: "Lead" }] },
  ],
  issues: [],
  truncated: false,
};
const FILE = new File(["x"], "filled.xlsx");
const onImported = vi.fn();
const onClose = vi.fn();
const open = (canExport = true) => renderWithProviders(<GovorgWorkbookDialog open onClose={onClose} onImported={onImported} canExport={canExport} />);
const choose = () => fireEvent.change(document.querySelector("input[type=file]") as Element, { target: { files: [FILE] } });

const TYPES = [
  { key: "Vision", label: "Vision", category: "Strategy", sort_order: 1 },
  { key: "Mission", label: "Mission", category: "Strategy", sort_order: 2 },
  { key: "Server", label: "Server", category: "Technology", sort_order: 3 },
  { key: "Old", label: "Old", category: "Technology", sort_order: 4, is_hidden: true },
];
const CATEGORIES = [
  { key: "Strategy", label: "Strategy", sort_order: 1 },
  { key: "Technology", label: "Technology", sort_order: 2 },
];

beforeEach(() => {
  mockApi.reset();
  vi.clearAllMocks();
  mockApi.on("get", "/metamodel/types", TYPES);
  mockApi.on("get", "/metamodel/relation-types", []);
  mockApi.on("get", "/metamodel/categories", CATEGORIES);
});
afterEach(() => i18n.changeLanguage("en"));

describe("download", () => {
  it.each([
    ["download", false, 'attachment; filename="govorg.xlsx"', "govorg.xlsx"],
    ["downloadBlank", true, "", "govorg_workbook.xlsx"],
  ])("%s", async (key, blank, header, name) => {
    mockApi.on("getRaw", /./, new Response("bytes", { headers: { "Content-Disposition": header } }));
    const { user } = open();
    await press(user, say(key));
    await waitFor(() => expect(saveBlob).toHaveBeenCalledWith(expect.anything(), name));
    expect(mockApi.callsOf("getRaw").map((c) => c.path)).toEqual([`/govorg-workbook/export?lang=en&blank=${blank}`]);
  });

  it("is not offered without the right to export", () => {
    open(false);
    expect(screen.queryByRole("button", { name: named(say("download")) })).toBeNull();
    expect(screen.queryByRole("group", { name: say("collect.domains") })).toBeNull();
    expect(screen.getByRole("button", { name: named(say("choose")) })).toBeEnabled();
  });
});

describe("a data collector", () => {
  const paths = () => mockApi.callsOf("getRaw").map((c) => c.path.split("&types=").slice(1));
  beforeEach(() => mockApi.on("getRaw", /./, () => new Response("bytes", { headers: { "Content-Disposition": 'attachment; filename="c.xlsx"' } })));

  it("covers the chosen domain, and everything again when it is taken back", async () => {
    const { user } = open();
    const strategy = await screen.findByRole("button", { name: "Strategy" });
    expect(strategy).toHaveAttribute("aria-pressed", "false");
    await user.click(strategy);
    expect(strategy).toHaveAttribute("aria-pressed", "true");
    await press(user, say("downloadBlank"));
    await waitFor(() => expect(saveBlob).toHaveBeenLastCalledWith(expect.anything(), "c_Strategy.xlsx"));
    await user.click(strategy);
    await press(user, say("downloadBlank"));
    await waitFor(() => expect(saveBlob).toHaveBeenLastCalledWith(expect.anything(), "c.xlsx"));
    expect(paths()).toEqual([["Vision", "Mission"], []]);
  });

  it("covers single building blocks, and never offers a hidden one", async () => {
    const { user } = open();
    await screen.findByRole("button", { name: "Strategy" });
    await user.click(screen.getByRole("combobox", { name: say("collect.blocks") }));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Vision", "Mission", "Server"]);
    await user.click(screen.getByRole("option", { name: "Mission" }));
    expect(screen.getByRole("button", { name: "Strategy" })).toHaveAttribute("aria-pressed", "false");
    await user.keyboard("{Escape}");
    await press(user, say("download"));
    await waitFor(() => expect(saveBlob).toHaveBeenLastCalledWith(expect.anything(), "c_Mission.xlsx"));
    expect(paths()).toEqual([["Mission"]]);
  });

  it("is put together and named by domain", () => {
    const a = { key: "a", label: "Data & AI / new", types: [{ key: "x", label: "X" }, { key: "y", label: "Y" }] };
    const b = { key: "b", label: "B", types: [{ key: "z", label: "Z" }] };
    expect(toggleDomain(a, ["z", "x"])).toEqual(["z", "x", "y"]);
    expect(toggleDomain(a, ["z", "x", "y"])).toEqual(["z"]);
    expect(collectorFileName("f.xlsx", [a, b], ["y", "x"])).toBe("f_Data_&_AI_new.xlsx");
    expect(collectorFileName("f.xlsx", [a, b], ["z"])).toBe("f_Z.xlsx");
    expect(collectorFileName("f.xlsx", [a, b], ["x", "z"])).toBe("f.xlsx");
    expect(collectorFileName("f.xlsx", [a, b], [])).toBe("f.xlsx");
  });
});

describe("import", () => {
  it("shows the changes first and writes only what was previewed", async () => {
    mockApi.on("upload", "/govorg-workbook/preview", RESULT);
    mockApi.on("upload", "/govorg-workbook/import", { ...RESULT, applied: true });
    const { user } = open();
    expect(screen.getByRole("button", { name: "Import" })).toBeDisabled();
    choose();
    expect(await screen.findByText(say("summary.ready", { file: "filled.xlsx" }))).toBeInTheDocument();
    expect(onImported).not.toHaveBeenCalled();
    expect(tables().map((t) => t.slice(1))).toEqual([
      [["Vision", "1", "1", "5", "0"]],
      [
        ["Vision", "4", "Serve", say("action.update"), `Name: Serve → ${say("empty")}`],
        ["Vision", "5", "Lead", say("action.create"), "Name: Lead"],
      ],
    ]);
    await press(user, say("importCount", { count: 2 }));
    expect(await screen.findByText(say("summary.applied", { file: "filled.xlsx" }))).toBeInTheDocument();
    expect(onImported).toHaveBeenCalledTimes(1);
    expect(mockApi.callsOf("upload").map((c) => c.path)).toEqual(["/govorg-workbook/preview", "/govorg-workbook/import"]);
    await press(user, "Close");
    expect(onClose).toHaveBeenCalled();
  });

  it("is refused while the workbook has an error", async () => {
    mockApi.on("upload", /preview/, { ...RESULT, errors: 1, warnings: 201, issues: [issue({ message: "Not allowed" }), ...Array.from({ length: 201 }, (_, i) => issue({ level: "warning", code: "sheet_ignored", sheet: `Sheet ${i}`, row: null, column: null }))] });
    open();
    choose();
    expect(await screen.findByText(say("summary.errors", { file: "filled.xlsx", count: 1 }))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Import" })).toBeDisabled();
    const issues = tables()[1];
    expect(issues[1]).toEqual([say("error"), "Vision", "4", "Name", "Not allowed"]);
    expect(issues[2]).toEqual([say("warning"), "Sheet 0", "", "", say("issue.sheet_ignored")]);
    expect(issues).toHaveLength(201);
    expect(screen.getByText(say("shown", { shown: 200, total: 202 }))).toBeInTheDocument();
  });

  it("has nothing to do when nothing changed", async () => {
    mockApi.on("upload", /preview/, { ...RESULT, created: 0, updated: 0, sheets: [], changes: [] });
    open();
    choose();
    expect(await screen.findByText(say("summary.nothing", { file: "filled.xlsx" }))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Import" })).toBeDisabled();
    expect(tables()).toEqual([]);
  });

  it("says that the inventory changed meanwhile, and writes nothing", async () => {
    mockApi.on("upload", /./, RESULT);
    const { user } = open();
    choose();
    await user.click(await screen.findByRole("button", { name: say("importCount", { count: 2 }) }));
    expect(await screen.findByText(say("outdated"))).toBeInTheDocument();
    expect(onImported).not.toHaveBeenCalled();
    choose();
    await waitFor(() => expect(screen.queryByText(say("outdated"))).toBeNull());
  });

  it("explains a file it cannot read, and otherwise repeats the message", async () => {
    mockApi.fail("upload", /preview/, 400, { code: "not_govorg" });
    open();
    choose();
    expect(await screen.findByRole("alert")).toHaveTextContent(say("file.not_govorg"));
    mockApi.fail("upload", /preview/, 500, "x");
    choose();
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("failed"));
  });
});

describe("the texts", () => {
  it("follow the reader's language", async () => {
    expect(["ar", "ar-SA", "en-GB", "fr", undefined].map(workbookLanguage)).toEqual(["ar", "ar", "en", "en", "en"]);
    const nested = issue({ code: "column_unknown", params: { key: column } });
    expect(issueText(nested)).toContain("Name");
    await i18n.changeLanguage("ar");
    expect(issueText(nested)).toContain("الاسم");
    expect(changeText({ column, old: null, new: "x" }, "create", "ar")).toBe("الاسم: x");
  });

  it("fall back to the server's words, then to a general one", () => {
    expect(issueText(issue({ code: "unheard", message: "Server words" }))).toBe("Server words");
    expect(issueText(issue({ code: "unheard" }))).toBe(say("issue.refused"));
    expect(issueText(issue({}))).toBe(say("issue.refused"));
  });

  it("shorten a long value", () => {
    expect(changeText({ column, old: "a".repeat(120), new: "b".repeat(121) }, "update", "en")).toBe(`Name: ${"a".repeat(120)} → ${"b".repeat(120)}…`);
  });
});

describe("the list of problems", () => {
  it("names a repeated problem once with its rows, and what only follows from another row last", () => {
    const wrong = { code: "option_unknown", params: { value: "x", allowed: { en: "A; B", ar: "أ; ب" } } };
    const follows = { code: "card_row_failed", params: { value: "Portal", sheet: "Application", other: 9 } };
    const groups = groupIssues([
      issue({ level: "warning", code: "read_only_ignored", row: 1 }),
      issue({ ...follows, row: 2 }),
      issue({ ...wrong, row: 4 }),
      issue({ ...wrong, row: 7 }),
      issue({ ...wrong, row: 8, column: null }),
    ]);
    expect(groups.map((g) => [g.issue.code, g.rows])).toEqual([
      ["option_unknown", [4, 7]],
      ["option_unknown", [8]],
      ["card_row_failed", [2]],
      ["read_only_ignored", [1]],
    ]);
    expect(groups[0].text).toContain("A; B");
    expect(groups[2].text).toContain("row 9 of the sheet Application");
  });
});
