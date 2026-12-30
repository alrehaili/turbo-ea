/**
 * The View Library keeps renderer availability and data coverage apart (fix
 * plan Part 08): an empty repository must not read as "ready".
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));
const profile = vi.hoisted(() => ({ value: "togaf" }));
vi.mock("@/hooks/useFrameworkProfile", () => ({
  useFrameworkProfile: () => ({ profile: profile.value, profileLoaded: true, invalidateProfile: () => {} }),
}));

import { mockApi } from "@/test/apiMock";
import { hookState } from "@/test/hooks";
import type { CardType } from "@/types";
import { renderWithProviders } from "@/test/render";
import ViewLibraryPage from "./ViewLibraryPage";

const vp = (code: string, blocks: string[]) => ({
  code,
  name_en: `View ${code}`,
  name_ar: code,
  domain: "applications",
  level: "logical",
  type: "list",
  building_blocks: blocks,
  target_route: "/inventory?type=Application",
  status: "available",
  sort_order: 0,
});

beforeEach(() => {
  mockApi.reset();
  profile.value = "togaf";
  hookState.metamodel.types = [];
  mockApi.on("get", "/viewpoints?page=1&page_size=100", {
    data: [vp("APP-01", ["Application", "Interface"]), vp("STR-01", ["Vision"])],
  });
});

describe("ViewLibraryPage", () => {
  it("says how many views can be drawn and, separately, how many have data", async () => {
    mockApi.on("get", "/viewpoints/coverage", {
      summary: {
        viewpoints: 2,
        renderer_available: 2,
        data: { complete: 0, partial: 1, empty: 0, not_measurable: 1 },
        measurable: 1,
      },
      viewpoints: [
        { code: "APP-01", data: "partial", blocks_counted: 2, blocks_with_cards: 1 },
        { code: "STR-01", data: "not_measurable", blocks_counted: 0, blocks_with_cards: 0 },
      ],
    });
    renderWithProviders(<ViewLibraryPage />);
    expect(await screen.findByTestId("vl-renderers")).toHaveTextContent("2/2 views can be drawn");
    expect(await screen.findByTestId("vl-data")).toHaveTextContent(
      "0/1 have data for every building block",
    );
    expect(screen.getByTestId("vp-data-APP-01")).toHaveTextContent("Data: 1 of 2 blocks");
    expect(screen.getByTestId("vp-data-STR-01")).toHaveTextContent("Not measured from cards");
    expect(screen.queryByText(/ready/)).not.toBeInTheDocument();
  });

  it("falls back to availability alone, and says so, when coverage cannot load", async () => {
    mockApi.fail("get", "/viewpoints/coverage", 500, "boom");
    renderWithProviders(<ViewLibraryPage />);
    expect(await screen.findByTestId("vl-renderers")).toHaveTextContent("2/2 views can be drawn");
    expect(
      await screen.findByText(/Data coverage could not be loaded/),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("vl-data")).not.toBeInTheDocument();
    expect(screen.queryByTestId("vp-data-APP-01")).not.toBeInTheDocument();
  });

  it("marks inactive building blocks", async () => {
    profile.value = "govorg";
    hookState.metamodel.types = [{ key: "Application", label: "Application" } as CardType];
    renderWithProviders(<ViewLibraryPage />);
    expect(await screen.findByText("Vision (inactive)")).toBeInTheDocument();
    expect(screen.getByText("Interface (inactive)")).toBeInTheDocument();
    expect(screen.queryByText("Application (inactive)")).not.toBeInTheDocument();
  });

  it("marks none on another metamodel, whose hidden types are something else", async () => {
    hookState.metamodel.types = [{ key: "Application", label: "Application" } as CardType];
    renderWithProviders(<ViewLibraryPage />);
    expect(await screen.findByText("View STR-01")).toBeInTheDocument();
    expect(screen.queryByText(/\(inactive\)/)).not.toBeInTheDocument();
  });
});
