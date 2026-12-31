import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { DmContent, DmFinding, DmFindingObject } from "@/types";
import FindingsList, { findingSection } from "./FindingsList";

const content = { entities: [], attributes: [], relationships: [] } as unknown as DmContent;
const object = (n: number, over: Partial<DmFindingObject> = {}): DmFindingObject => ({
  id: `o${n}`,
  kind: "attribute",
  name: `column_${n}`,
  entity_id: "t",
  entity_name: "Orders",
  ...over,
});
const finding = (over: Partial<DmFinding>): DmFinding => ({
  code: "DM_NATIVE_TYPE_MISSING",
  severity: "warning",
  phase: "advisory",
  message: "server text",
  object_ids: [],
  path: null,
  ...over,
});

it("sends each finding to the tab that resolves it", () => {
  expect(findingSection("DM_TABLE_KEY_MISSING", object(1, { kind: "entity" }))).toBe("keys");
  expect(findingSection("DM_ENTITY_UNREFINED", object(1, { kind: "entity" }))).toBe("traceability");
  expect(findingSection("DM_NATIVE_TYPE_MISSING", object(1))).toBe("attributes");
  expect(findingSection("DM_DEFINITION_MISSING", object(1, { kind: "entity" }))).toBe("overview");
});

describe("FindingsList", () => {
  it("says what a known finding means and how to resolve it, and opens its element", async () => {
    const onOpen = vi.fn();
    const objects = Array.from({ length: 10 }, (_, i) => object(i));
    render(<FindingsList findings={[finding({ objects, object_ids: objects.map((o) => o.id) })]} content={content} onOpen={onOpen} />);
    expect(screen.getByText("Columns without a native database type: 10")).toBeInTheDocument();
    expect(screen.getByText(/None is guessed for you/)).toBeInTheDocument();
    expect(screen.queryByText("server text")).toBeNull();
    expect(screen.queryByText(/DM_NATIVE/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Orders · column_9" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Show all 10" }));
    await userEvent.click(screen.getByRole("button", { name: "Orders · column_9" }));
    expect(onOpen).toHaveBeenCalledWith(objects[9], "attributes");
  });

  it("groups by what must be done, blocking findings first, and shows the server's text for an unknown code", () => {
    render(
      <FindingsList
        findings={[finding({ severity: "info", code: "DM_DEFINITION_MISSING" }), finding({ severity: "error", code: "DM_SOMETHING_NEW", message: "Something else" })]}
        content={content}
      />,
    );
    expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual(["Errors", "Suggestions"]);
    expect(screen.getByText("Something else")).toBeInTheDocument();
  });
});
