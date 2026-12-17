import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@/i18n";
import { dmView } from "@/test/fixtures/dataModel";
import LayoutChangeSummary from "./LayoutChangeSummary";

describe("layout summary presentation", () => {
  it("names objects and changes without leading with coordinates", async () => {
    render(<LayoutChangeSummary change={{ id: "v", name: "Main", collection: "views", status: "changed", fields: [] }} before={dmView({ a: { x: 0, y: 0, collapsed: false }, b: { x: 0, y: 0, collapsed: false } })} after={dmView({ a: { x: 10, y: 20, collapsed: true }, c: { x: 4, y: 3, collapsed: false } })} names={new Map([["a", "Customer"], ["b", "Invoice"], ["c", "Order"]])} details={<div>Coordinates: 10, 20</div>} />);
    expect(screen.getByText("“Customer” repositioned in view “Main”.")).toBeInTheDocument();
    expect(screen.getByText("“Customer” collapsed in view “Main”.")).toBeInTheDocument();
    expect(screen.getByText("“Invoice” removed from view “Main”.")).toBeInTheDocument();
    expect(screen.getByText("“Order” added to view “Main”.")).toBeInTheDocument();
    expect(screen.queryByText("Coordinates: 10, 20")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Technical details" }));
    expect(screen.getByText("Coordinates: 10, 20")).toBeInTheDocument();
  });
  it("describes renamed views", () => {
    render(<LayoutChangeSummary change={{ id: "v", name: "Overview", collection: "views", status: "changed", fields: [] }} before={dmView({})} after={{ ...dmView({}), name: "Overview" }} names={new Map()} details={null} />);
    expect(screen.getByText("View renamed from “Main” to “Overview”.")).toBeInTheDocument();
  });
});
