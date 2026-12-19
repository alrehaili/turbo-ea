import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";

const get = vi.fn();
vi.mock("@/api/client", () => ({ api: { get: (p: string) => get(p), post: vi.fn() } }));
vi.mock("@/hooks/useMetamodel", () => ({ useMetamodel: () => ({ types: [], relationTypes: [], loading: false }) }));
vi.mock("@/components/CardPicker", () => ({ default: () => null }));

import GapAnalysisReport from "./GapAnalysisReport";

const report = {
  buckets: {
    create: [
      {
        id: "t1",
        name: "HR Target",
        type: "Application",
        architecture_state: "target",
        change_type: null,
        initiatives: [{ id: "i1", name: "HR Delivery", transition_role: "introduces" }],
      },
    ],
    replace: [],
    modify: [],
    retire: [],
  },
  untraceable: [],
  summary: { total_changes: 1, create: 1, replace: 0, modify: 0, retire: 0, untraceable: 0 },
};

describe("GapAnalysisReport (assessment F03 / F05)", () => {
  it("explains what classifies a replacement and why initiatives are not changes", async () => {
    get.mockResolvedValue(report);
    render(
      <MemoryRouter>
        <GapAnalysisReport />
      </MemoryRouter>,
    );
    expect(await screen.findByText("HR Target")).toBeInTheDocument();
    const help = screen.getByTestId("gap-classification-help");
    expect(help).toHaveTextContent("Succeeds field");
    expect(help).toHaveTextContent("Lineage section document history only");
    expect(help).toHaveTextContent("the Transition Roadmap still lists them");
    expect(screen.queryByText(/Untraceable: [1-9]/)).not.toBeInTheDocument();
  });
});
