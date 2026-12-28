import type { ReactNode } from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";

const get = vi.fn();
vi.mock("@/api/client", () => ({ api: { get: (path: string) => get(path) } }));
vi.mock("./ReportShell", () => ({
  default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

import ExceptionWaiverMatrix from "./ExceptionWaiverMatrix";
import StandardsComplianceMatrix from "./StandardsComplianceMatrix";

const standards = [{ id: "s1", name: "Legacy SOAP", mandate: "mandatory" }];
const future = "2099-01-01";

function exc(id: string, status: string, card: string, extra: Record<string, unknown> = {}) {
  return { id, standard_id: "s1", status, expiry_date: future, card: { id: card, name: `App ${id}` }, ...extra };
}

/**
 * Both report pages read the exception register (D-40). A remediated or
 * withdrawn exception is closed and no longer a waiver; a submitted but
 * unverified remediation still waives until its expiry.
 */
describe("exception register consumers (D-40 states)", () => {
  beforeEach(() => get.mockReset());

  it("ExceptionWaiverMatrix lists every exception with the status of its register", async () => {
    const register = [
      exc("open", "approved", "c1", { risk_level: "high" }),
      exc("late", "expired", "c5", { past_expiry: true }),
      exc("pending", "remediation_submitted", "c2", { past_expiry: true }),
      exc("closed", "remediated", "c3"),
      exc("gone", "withdrawn", "c4", { risks_withheld: true }),
      exc("no", "rejected", "c6"),
      exc("asked", "requested", "c7", { expiry_date: null }),
    ];
    get.mockImplementation((path: string) =>
      Promise.resolve(path === "/tech-standards" ? standards : register),
    );
    render(
      <MemoryRouter>
        <ExceptionWaiverMatrix />
      </MemoryRouter>,
    );
    await screen.findByText("App open");
    // What waits for a decision first, what is closed last.
    expect(screen.getAllByText(/^App /).map((el) => el.textContent)).toEqual([
      "App asked",
      "App open",
      "App late",
      "App pending",
      "App closed",
      "App no",
      "App gone",
    ]);
    const row = (name: string) => {
      const cells = within(screen.getByText(name).closest("tr")!).getAllByRole("cell");
      return cells.map((c) => c.textContent);
    };
    expect(row("App open")[2]).toBe("Approved");
    expect(row("App late")[2]).toBe("Expired");
    // Its remediation is not verified, and its waiver has run out.
    expect(row("App pending")[2]).toBe("Remediation submittedpast its expiry date");
    expect(row("App closed")[2]).toBe("Remediated");
    expect(row("App gone")[2]).toBe("Withdrawn");
    expect(row("App no")[2]).toBe("Rejected");
    expect(row("App asked").slice(2, 4)).toEqual(["Requested", "Not recorded"]);
    // The risk is the recorded one, never worked out from the mandate or the date.
    expect(row("App open")[4]).toBe("High");
    expect(row("App late")[4]).toBe("Not recorded");
    expect(row("App gone")[4]).toBe("Not shown to your role");
  });

  it("StandardsComplianceMatrix counts only live waivers against an app", async () => {
    const apps = [
      { id: "a-live", name: "Live waiver" },
      { id: "a-sub", name: "Awaiting verification" },
      { id: "a-done", name: "Remediated" },
      { id: "a-wd", name: "Withdrawn" },
      { id: "a-late", name: "Past expiry" },
    ];
    const register = [
      exc("1", "approved", "a-live"),
      exc("2", "remediation_submitted", "a-sub"),
      exc("3", "remediated", "a-done"),
      exc("4", "withdrawn", "a-wd"),
      exc("5", "remediation_submitted", "a-late", { past_expiry: true }),
    ];
    get.mockImplementation((path?: string) => {
      if (path?.startsWith("/cards")) return Promise.resolve({ items: apps });
      if (path === "/tech-standards") return Promise.resolve(standards);
      return Promise.resolve(register);
    });
    render(<StandardsComplianceMatrix />);
    await screen.findByText("Live waiver");
    const rate = (name: string) => screen.getByText(name).closest("tr")?.textContent ?? "";
    // One column: a live waiver makes the app non-compliant with it (0 %).
    expect(rate("Live waiver")).not.toContain("100%");
    expect(rate("Live waiver")).toMatch(/(^|\D)0%/);
    expect(rate("Awaiting verification")).not.toContain("100%");
    expect(rate("Remediated")).toContain("100%");
    expect(rate("Withdrawn")).toContain("100%");
    expect(rate("Past expiry")).toContain("100%");
  });
});
