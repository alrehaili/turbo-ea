/** The implementation queue on the ARB page (fix plan Part 06). */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));

import { mockApi } from "@/test/apiMock";
import { renderWithProviders } from "@/test/render";
import ImplementationQueue from "./ImplementationQueue";

const ITEMS = [
  {
    kind: "arb",
    id: "r1",
    title: "Billing platform",
    reference: null,
    approved_at: "2026-11-01T10:00:00Z",
    disposition: "required",
    due_date: null,
    overdue: false,
    link: "/arb?review=r1",
  },
  {
    kind: "adr",
    id: "a1",
    title: "Use the shared gateway",
    reference: "ADR-007",
    approved_at: null,
    disposition: "not_assessed",
    due_date: "2026-01-01",
    overdue: true,
    link: "/ea-delivery/adr/a1/preview",
  },
];

describe("ImplementationQueue", () => {
  beforeEach(() => mockApi.reset());

  it("lists each decision waiting for a plan, linked to its page", async () => {
    mockApi.on("get", "/decisions/implementation-queue", { items: ITEMS });
    renderWithProviders(<ImplementationQueue />);
    expect(
      await screen.findByText("2 approved decisions waiting for an implementation plan"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Billing platform" })).toHaveAttribute(
      "href",
      "/arb?review=r1",
    );
    expect(screen.getByRole("link", { name: "ADR-007 — Use the shared gateway" })).toBeInTheDocument();
    expect(screen.getByText("Needs a plan")).toBeInTheDocument();
    expect(screen.getByText("Not yet assessed")).toBeInTheDocument();
    expect(screen.getByText("Overdue")).toBeInTheDocument();
  });

  it("renders nothing when the queue is empty", async () => {
    mockApi.on("get", "/decisions/implementation-queue", { items: [] });
    const { container } = renderWithProviders(<ImplementationQueue />);
    await vi.waitFor(() =>
      expect(mockApi.callsOf("get", "/decisions/implementation-queue")).toHaveLength(1),
    );
    expect(container.querySelector("[data-testid='implementation-queue']")).toBeNull();
  });
});
