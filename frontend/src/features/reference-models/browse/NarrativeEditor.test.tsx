import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));

import { mockApi } from "@/test/apiMock";
import { renderWithProviders } from "@/test/render";
import type { ReferenceModel } from "@/types";
import NarrativeEditor from "./NarrativeEditor";

const MODEL = {
  id: "m1",
  name: "Business RM",
  narrative: {
    panels: [
      { id: "p1", title: "الرسالة", kind: "text", text: "Mission نص", items: [], placement: "header" },
      { id: "p2", title: "", kind: "list", text: "", items: ["A", "ب"], placement: "grid" },
    ],
  },
} as unknown as ReferenceModel;

beforeEach(() => mockApi.reset());

describe("NarrativeEditor", () => {
  it("has one box per text, saves it as written and lets it set its direction", async () => {
    mockApi.on("patch", "/reference-models/m1/narrative", MODEL);
    const onSaved = vi.fn();
    renderWithProviders(
      <NarrativeEditor open model={MODEL} onClose={() => {}} onSaved={onSaved} />,
    );
    const title = await screen.findByDisplayValue("الرسالة");
    expect(title).toHaveAttribute("dir", "auto");
    expect(screen.getByDisplayValue("Mission نص")).toHaveAttribute("dir", "auto");
    expect(screen.getByDisplayValue(/^A\s+ب$/)).toHaveAttribute("dir", "auto");
    expect(screen.queryByLabelText(/Arabic/)).not.toBeInTheDocument();
    fireEvent.change(title, { target: { value: "الرسالة Mission" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(mockApi.calls.filter((c) => c.method === "patch")).toEqual([
      {
        method: "patch",
        path: "/reference-models/m1/narrative",
        body: {
          panels: [
            { ...MODEL.narrative!.panels[0], title: "الرسالة Mission" },
            MODEL.narrative!.panels[1],
          ],
        },
      },
    ]);
  });

  it("leaves an empty box in the direction of the page", async () => {
    const panels = [
      { id: "p1", title: "", kind: "text", text: "", items: [], placement: "grid" },
      { id: "p2", title: "", kind: "list", text: "", items: [], placement: "grid" },
    ];
    const model = { ...MODEL, narrative: { panels } } as unknown as ReferenceModel;
    renderWithProviders(<NarrativeEditor open model={model} onClose={() => {}} onSaved={() => {}} />);
    await screen.findByRole("button", { name: "Save" });
    const boxes = screen.getAllByRole("textbox");
    expect(boxes).toHaveLength(4);
    for (const box of boxes) expect(box).not.toHaveAttribute("dir");
  });
});
