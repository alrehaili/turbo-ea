import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@/i18n";
import { api } from "@/api/client";
import type { MetamodelReleaseStatus } from "@/types";
import MetamodelReleasePanel from "./MetamodelReleasePanel";

vi.mock("@/api/client", async (original) => ({
  ...(await original<typeof import("@/api/client")>()),
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const CURRENT: MetamodelReleaseStatus = {
  profile: "govorg",
  specification: "FC06.1",
  installed: "1.0.0",
  shipped: "1.0.0",
  pending: false,
  changes: [],
  conflicts: [],
  outside_definition: [],
  local_fields: [],
  native_relationships: [
    {
      ref: "REL-017",
      source_type_key: "Objective",
      target_type_key: "Objective",
      label: "Contains",
      held_in: "hierarchy",
    },
  ],
  counts: { blocks: 55, attributes: 721, relationships: 502, dga_rows: 734 },
  history: [
    {
      version: "1.0.0",
      origin: "installation",
      applied_at: "2026-12-23T00:00:00Z",
      applied_by: null,
      summary: {},
    },
  ],
};

const PENDING: MetamodelReleaseStatus = {
  ...CURRENT,
  shipped: "1.1.0",
  pending: true,
  changes: [
    { kind: "type", key: "Vision", label: "Vision", action: "update", parts: ["fields: Scope"] },
    { kind: "type", key: "Hub", label: "Hub", action: "create", parts: [] },
  ],
  outside_definition: [
    { kind: "type", key: "Old", label: "Old type", reason: "retired", cards: 3 },
    { kind: "relation_type", key: "relX", label: "Mine", reason: "local", cards: null },
  ],
  local_fields: [{ type: "Vision", type_label: "Vision", key: "extra", label: "Extra" }],
};

const answer = (status: MetamodelReleaseStatus) => vi.mocked(api.get).mockResolvedValue(status);

beforeEach(() => vi.clearAllMocks());

describe("MetamodelReleasePanel", () => {
  it("shows an up-to-date release with nothing to apply", async () => {
    answer(CURRENT);
    render(<MetamodelReleasePanel types={[]} onApplied={vi.fn()} />);
    expect(await screen.findByText("GovOrg metamodel 1.0.0")).toBeInTheDocument();
    expect(screen.getByText("Up to date")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Specification FC06.1: 55 building blocks, 721 attributes, 502 relationships",
      ),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Details" }));
    expect(screen.getByText("0 changes to the approved structure")).toBeInTheDocument();
    expect(screen.getByText("1 relationship held by a built-in feature")).toBeInTheDocument();
    expect(screen.getByText("Objective Contains Objective (REL-017)")).toBeInTheDocument();
    expect(screen.getByText("Set as the card's parent")).toBeInTheDocument();
    expect(screen.getByText(/Version 1.0.0 was installed on/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Apply version/ })).not.toBeInTheDocument();
  });

  it("lists a pending release's changes and the local additions, then applies it", async () => {
    answer(PENDING);
    vi.mocked(api.post).mockResolvedValue({});
    const onApplied = vi.fn();
    render(<MetamodelReleasePanel types={[]} onApplied={onApplied} />);
    expect(await screen.findByText("Version 1.1.0 is available")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Review changes" }));
    expect(screen.getByText("Vision (Vision)")).toBeInTheDocument();
    expect(screen.getByText("fields: Scope")).toBeInTheDocument();
    expect(screen.getByText("New")).toBeInTheDocument();
    expect(screen.getByText("3 items outside the approved structure")).toBeInTheDocument();
    expect(screen.getByText("Retired by a newer version · 3 cards")).toBeInTheDocument();
    expect(screen.getByText("Added by this workspace")).toBeInTheDocument();
    expect(screen.getByText("Vision: Extra")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Apply version 1.1.0" }));
    await waitFor(() => expect(onApplied).toHaveBeenCalledTimes(1));
    expect(api.post).toHaveBeenCalledWith("/metamodel/release/apply", { version: "1.1.0" });
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
  });

  it("does not apply over a local field that holds something else", async () => {
    answer({
      ...PENDING,
      conflicts: [{ type: "Application", type_label: "Application", key: "rto", label: "Our RTO" }],
    });
    render(<MetamodelReleasePanel types={[]} onApplied={vi.fn()} />);
    await userEvent.click(await screen.findByRole("button", { name: "Review changes" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Application: Our RTO (rto)");
    expect(screen.getByRole("button", { name: "Apply version 1.1.0" })).toBeDisabled();
  });

  it("keeps the dialog open with the reason when applying fails", async () => {
    answer({ ...PENDING, pending: false });
    vi.mocked(api.post).mockRejectedValue(new Error("Not this one"));
    const onApplied = vi.fn();
    render(<MetamodelReleasePanel types={[]} onApplied={onApplied} />);
    expect(await screen.findByText("Differs from the approved version")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Review changes" }));
    await userEvent.click(screen.getByRole("button", { name: "Apply version 1.1.0" }));
    expect(await screen.findByText("Not this one")).toBeInTheDocument();
    expect(onApplied).not.toHaveBeenCalled();
  });

  it("says when the version cannot be loaded", async () => {
    vi.mocked(api.get).mockRejectedValue(new Error("x"));
    render(<MetamodelReleasePanel types={[]} onApplied={vi.fn()} />);
    expect(
      await screen.findByText("The metamodel version could not be loaded."),
    ).toBeInTheDocument();
  });
});
