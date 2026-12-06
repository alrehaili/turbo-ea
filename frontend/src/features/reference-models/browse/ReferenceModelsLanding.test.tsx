/**
 * Reference Models landing: a published kit-preview starter is marked as an
 * illustrative sample, so its coverage is never read as conformance against
 * the national model (fix plan Part 05).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";

vi.mock("@/api/client", () =>
  import("@/test/apiMock").then((m) => m.apiClientModule()),
);

import { mockApi } from "@/test/apiMock";
import { renderWithProviders, userWith } from "@/test/render";
import ReferenceModelsLanding from "./ReferenceModelsLanding";

const model = (over: Record<string, unknown>) => ({
  id: "m1",
  domain: "business",
  key: null,
  name: "Agency BRM",
  name_ar: null,
  description: null,
  version: "1.0",
  source: "agency",
  status: "published",
  built_in: false,
  created_by: null,
  published_by: null,
  published_at: null,
  created_at: null,
  item_count: 4,
  illustrative: false,
  ...over,
});

function renderWith(m: Record<string, unknown>) {
  mockApi.on("get", "/reference-models/overview", {
    models: [
      {
        domain: "business",
        card_type: "BusinessCapability",
        card_types: ["BusinessCapability"],
        code_field: "brmCode",
        model: model(m),
        covered_items: 2,
        total_cards: 5,
        mapped_cards: 3,
        unmatched_cards: 1,
        uncoded_cards: 1,
      },
    ],
  });
  return renderWithProviders(<ReferenceModelsLanding />, {
    route: "/reference-models",
    user: userWith("reference_models.view"),
  });
}

describe("ReferenceModelsLanding", () => {
  beforeEach(() => mockApi.reset());

  it("marks a published kit-preview starter as an illustrative sample", async () => {
    renderWith({
      key: "nea_business_preview",
      name: "National Business RM (kit preview)",
      illustrative: true,
    });
    const chip = await screen.findByText("Illustrative sample");
    expect(chip.closest("[title]")).toHaveAttribute(
      "title",
      expect.stringContaining("not the published national model"),
    );
  });

  it("shows no marker on an agency's own model", async () => {
    renderWith({});
    await screen.findByText("Agency BRM");
    expect(screen.queryByText("Illustrative sample")).not.toBeInTheDocument();
  });
});
