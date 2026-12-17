import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@/i18n";
import RevisionChangeDetails from "./RevisionChangeDetails";

describe("lean revision details", () => {
  it("retains all values when the only changes are already visible in the row", async () => {
    render(<RevisionChangeDetails column change={{ id: "a", collection: "attributes", name: "email", status: "changed", fields: [{ path: "name", before: "email", after: "contact_email" }] }} fieldLabel={(path) => path} format={String} />);
    expect(screen.getByText(/No additional properties changed/)).toBeInTheDocument();
    expect(screen.queryByText("contact_email")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Values already shown in the row (1)" }));
    expect(screen.getByText("email")).toBeInTheDocument();
    expect(screen.getByText("contact_email")).toBeInTheDocument();
  });
  for (const status of ["added", "removed"] as const) it(`keeps ${status} details one-sided with supplemental data first`, async () => {
    const fields = ["name", "definition", "ordinal"].map((path) => ({ path, before: status === "removed" ? `old ${path}` : undefined, after: status === "added" ? `new ${path}` : undefined }));
    render(<RevisionChangeDetails column change={{ id: "a", collection: "attributes", name: "email", status, fields }} fieldLabel={(path) => path} format={String} />);
    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("columnheader")).toHaveLength(2);
    expect(within(table).getByText("definition")).toBeInTheDocument();
    expect(within(table).getByText("ordinal")).toBeInTheDocument();
    expect(within(table).queryByText("name")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Values already shown in the row (1)" }));
    expect(screen.getByText(status === "added" ? "new name" : "old name")).toBeInTheDocument();
    expect(screen.queryByText("undefined")).not.toBeInTheDocument();
  });
});
