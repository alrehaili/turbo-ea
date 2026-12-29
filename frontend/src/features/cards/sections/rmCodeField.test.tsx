/** A reference code on a card: shown with its name, and found by code or name. */
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@/i18n";

vi.mock("@/api/client", async (original) => ({
  ...(await original<typeof import("@/api/client")>()),
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

import { api } from "@/api/client";
import { invalidateActiveReferenceModels } from "@/hooks/useActiveReferenceModels";
import type { FieldDef } from "@/types";
import { FieldEditor, FieldValue } from "./cardDetailUtils";

const field: FieldDef = { key: "brmCode", label: "Business code", type: "text" };
const ITEMS = [
  { id: "1", code: "B1", name: "Citizen services" },
  { id: "2", code: "B2", name: "Shared administration" },
];

function publish(published: boolean) {
  vi.mocked(api.get).mockImplementation(async (path: string) =>
    path.includes("domain=")
      ? { items: ITEMS }
      : published ? { business: { name: "Sample", version: "1.0" } } : {},
  );
}
function Editor() {
  const [value, setValue] = useState<unknown>("");
  return (
    <>
      <FieldEditor field={field} value={value} onChange={setValue} />
      <output>{String(value ?? "")}</output>
    </>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  invalidateActiveReferenceModels();
});

describe("a reference code", () => {
  it("shows the name of its element, or that the model has none", async () => {
    publish(true);
    render(<FieldValue field={field} value="B1" />);
    expect(await screen.findByText("Citizen services")).toBeInTheDocument();
    render(<FieldValue field={field} value="ZZ" />);
    expect(await screen.findByText("Not in the published reference model")).toBeInTheDocument();
  });

  it("is only a code while no model is published", async () => {
    publish(false);
    render(<FieldValue field={field} value="B1" />);
    expect(screen.getByText("B1")).toBeInTheDocument();
    await vi.waitFor(() => expect(api.get).toHaveBeenCalled());
    expect(screen.queryByText(/reference model/)).not.toBeInTheDocument();
  });

  it("is found by name from the first letters typed", async () => {
    publish(true);
    const user = userEvent.setup();
    render(<Editor />);
    const box = await screen.findByRole("combobox", { name: "Business code" });
    await user.click(box);
    await user.paste("citizen");
    const options = await screen.findAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual(["B1Citizen services"]);
    await user.click(options[0]);
    expect(screen.getByRole("status")).toHaveTextContent("B1");
    expect(await screen.findByText("Citizen services")).toBeInTheDocument();
  });
});
