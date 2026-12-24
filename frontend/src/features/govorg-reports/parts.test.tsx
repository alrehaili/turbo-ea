import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));
vi.mock("@/components/CardPicker", () => import("@/test/govorgReports").then((m) => m.cardPickerModule()));
vi.mock("@/components/UserMultiSelect", () => import("@/test/govorgReports").then((m) => m.userPickerModule()));
vi.mock("@/features/reports/ReportShell", () => import("@/test/govorgReports").then((m) => m.reportShellModule()));
vi.mock("@/features/reports/MetricCard", () => import("@/test/govorgReports").then((m) => m.metricCardModule()));

import { ApiError } from "@/api/client";
import { tables, say, field, withGovorgMetamodel } from "@/test/govorgReports";
import { renderWithProviders } from "@/test/render";
import { CardLinks, pct, ReportTable, share, sheet, useErrorText, type Column } from "./parts";
import { useFieldValue } from "./useFieldValue";

interface Row {
  id: number;
  name: string;
  level: number | null;
}
const COLUMNS: Column<Row>[] = [
  { label: "Name", text: (r) => r.name },
  { label: "Level", text: (r) => r.level },
];
const rows = (n: number): Row[] =>
  Array.from({ length: n }, (_, i) => ({ id: i, name: `Card ${String(i + 1).padStart(3, "0")}`, level: i === 0 ? null : i }));
const shown = () => tables()[0].slice(1).map((r) => r[0]);

beforeEach(() => withGovorgMetamodel());

describe("figures", () => {
  it("keeps the unknown apart from zero", () => {
    expect(pct(null)).toBe("—");
    expect(pct(0)).toBe("0%");
    expect(share(0, 0)).toBeNull();
    expect(share(0, 4)).toBe(0);
    expect(share(1, 3)).toBe(33.3);
  });

  it("exports the text of each cell, and nothing for the unknown", () => {
    expect(sheet("S", COLUMNS, rows(2))).toEqual({
      name: "S",
      columns: [
        { key: "c0", label: "Name" },
        { key: "c1", label: "Level" },
      ],
      rows: [
        { c0: "Card 001", c1: "" },
        { c0: "Card 002", c1: 1 },
      ],
    });
  });
});

describe("CardLinks", () => {
  it("links each card and leaves out the one the reader may not see", () => {
    renderWithProviders(<CardLinks cards={[{ id: "a", name: "A", type: "T" }, null, { id: "b", name: "B", type: "T" }]} />);
    expect(screen.getAllByRole("link").map((l) => [l.textContent, l.getAttribute("href")])).toEqual([
      ["A", "/cards/a"],
      ["B", "/cards/b"],
    ]);
    expect(document.body).toHaveTextContent("A, B");
  });
});

describe("ReportTable", () => {
  const table = (n: number, onRow?: (r: Row) => void) =>
    renderWithProviders(<ReportTable title="T" columns={COLUMNS} rows={rows(n)} rowKey={(r) => String(r.id)} empty="Nothing yet" onRow={onRow} />);

  it("says so when there is nothing, without a search box", () => {
    table(0);
    expect(shown()).toEqual(["Nothing yet"]);
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  it("offers the search above ten rows only", () => {
    table(10);
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.queryByText(say("table.perPage"))).toBeNull();
    expect(tables()[0][1]).toEqual(["Card 001", "—"]);
  });

  it("finds a row by any of its texts, and says when none matches", async () => {
    const { user } = table(30);
    await user.type(field(say("table.search")), "  CARD 012 ");
    expect(shown()).toEqual(["Card 012"]);
    await user.clear(field(say("table.search")));
    await user.type(field(say("table.search")), "zzz");
    expect(shown()).toEqual([say("table.noMatch")]);
  });

  it("pages through the rows, and a search starts at the first page", async () => {
    const { user } = table(130);
    expect(shown()).toHaveLength(25);
    await user.click(screen.getByRole("button", { name: /next page/i }));
    expect(shown()[0]).toBe("Card 026");
    await user.type(field(say("table.search")), "Card 0");
    expect(shown()[0]).toBe("Card 001");
    await user.click(screen.getByRole("combobox"));
    await user.click(within(screen.getByRole("listbox")).getByText(say("table.all")));
    expect(shown()).toHaveLength(99);
  });

  it("opens the row that was clicked", async () => {
    const opened = vi.fn();
    const { user } = table(2, opened);
    await user.click(screen.getByText("Card 002"));
    expect(opened).toHaveBeenCalledWith({ id: 1, name: "Card 002", level: 1 });
  });
});

describe("texts", () => {
  function Texts({ error }: { error: unknown }) {
    const text = useErrorText();
    const { list, typeName } = useFieldValue();
    return (
      <ul>
        <li>{text(error)}</li>
        <li>{list("deliveryStatus", ["proposed", "unheard"])}</li>
        <li>{typeName("Application")}</li>
        <li>{typeName("Unheard")}</li>
      </ul>
    );
  }
  const items = () => screen.getAllByRole("listitem").map((i) => i.textContent);

  it("names the rule that was broken, and options and types as the metamodel does", () => {
    renderWithProviders(<Texts error={new ApiError("raw", 409, { code: "no_trace" } as never)} />);
    expect(items()).toEqual([say("error.no_trace"), "Proposed, unheard", "Application", "Unheard"]);
  });

  it("keeps the message of an error without a rule", () => {
    renderWithProviders(<Texts error="plain" />);
    expect(items()[0]).toBe("plain");
  });

  it("keeps the message of a rule it does not know", () => {
    renderWithProviders(<Texts error={new ApiError("raw", 409, { code: "unheard" } as never)} />);
    expect(items()[0]).toBe("raw");
  });
});
