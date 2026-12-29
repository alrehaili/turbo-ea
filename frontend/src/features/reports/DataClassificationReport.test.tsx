import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import "@/i18n";

vi.mock("@/api/client", async (original) => ({
  ...(await original<typeof import("@/api/client")>()),
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock("@/hooks/useMetamodel", () => {
  const option = (key: string, label: string) => ({ key, label });
  const type = {
    key: "DataObject",
    fields_schema: [
      {
        section: "D",
        fields: [
          { key: "dataClassification", type: "single_select", options: [option("secret", "Secret")] },
          { key: "dataSensitivity", type: "single_select", options: [option("internal", "Internal")] },
        ],
      },
    ],
  };
  const getType = () => type;
  return { useMetamodel: () => ({ getType, types: [type], relationTypes: [], loading: false }) };
});
vi.mock("./ReportShell", () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

import { api } from "@/api/client";
import DataClassificationReport from "./DataClassificationReport";

const show = () =>
  render(
    <MemoryRouter>
      <DataClassificationReport />
    </MemoryRouter>,
  );
const rows = (table: HTMLElement) =>
  within(table)
    .getAllByRole("row")
    .slice(1)
    .map((r) => within(r).getAllByRole("cell").map((c) => c.textContent));

beforeEach(() => vi.clearAllMocks());

describe("DataClassificationReport", () => {
  it("never counts a sensitivity as a classification", async () => {
    vi.mocked(api.get).mockResolvedValue({
      items: [
        { id: "1", name: "Licence", attributes: { dataClassification: "secret" } },
        { id: "2", name: "Applicant", attributes: { dataSensitivity: "internal" } },
        { id: "3", name: "Fee", attributes: { dataSensitivity: "internal", isPersonalData: true } },
        { id: "4", name: "Bare", attributes: null },
      ],
    });
    show();
    const [classified, sensitivity] = await screen.findAllByRole("table");
    expect(rows(classified)).toEqual([
      ["No official classification", "3", "1", "33%"],
      ["Secret", "1", "1", "100%"],
    ]);
    expect(rows(sensitivity)).toEqual([["Internal", "2", "1", "50%"]]);
    expect(
      screen.getByText(/2 data objects have a sensitivity but no official classification/),
    ).toBeInTheDocument();
  });

  it("shows one table where no sensitivity is recorded", async () => {
    vi.mocked(api.get).mockResolvedValue({
      items: [{ id: "1", name: "Licence", attributes: { dataClassification: "secret" } }],
    });
    show();
    expect(await screen.findAllByRole("table")).toHaveLength(1);
  });
});
