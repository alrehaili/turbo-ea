import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
// The picker is exercised by its own suite; here it only hands over cards.
vi.mock("@/components/CardPicker", () => ({
  default: ({
    label,
    multiple,
    onChange,
  }: {
    label: string;
    multiple?: boolean;
    onChange: (v: unknown) => void;
  }) => {
    const card = { id: `${label}-id`, name: `${label} card`, type: "X" };
    return (
      <button onClick={() => onChange(multiple ? [card] : card)}>pick {label}</button>
    );
  },
}));

import { mockApi } from "@/test/apiMock";
import { renderWithProviders, userWith } from "@/test/render";
import type { BenefitDetail } from "@/types";
import BenefitFormDialog from "./BenefitFormDialog";

function benefit(over: Record<string, unknown>): BenefitDetail {
  return {
    id: "b1",
    title: "Cheaper hosting",
    description: "Move to shared hosting",
    benefit_type: "cost_saving",
    measurement: "financial",
    status: "planned",
    currency: "USD",
    recurrence: "one_time",
    planned_amount: 1000,
    baseline_amount: 5000,
    counterfactual_amount: null,
    counterfactual_note: null,
    method_note: "Invoices",
    expected_fiscal_year: 2027,
    initiatives: [{ id: "i1", name: "Cloud move", type: "Initiative", classification: "direct" }],
    affected: [],
    kpi_card: null,
    decision: null,
    ...over,
  } as unknown as BenefitDetail;
}

function render(b: BenefitDetail | null, user = userWith("adr.view", "arb.view")) {
  const onSaved = vi.fn();
  const onClose = vi.fn();
  const r = renderWithProviders(
    <BenefitFormDialog open benefit={b} onClose={onClose} onSaved={onSaved} />,
    { user },
  );
  return { ...r, onSaved, onClose, dialog: screen.getByRole("dialog") };
}

async function choose(dialog: HTMLElement, label: string, option: string) {
  fireEvent.mouseDown(within(dialog).getByLabelText(label));
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

beforeEach(() => {
  mockApi.reset();
  mockApi.on("post", "/benefits", { id: "new" });
  mockApi.on("patch", /^\/benefits\//, { id: "b1" });
  mockApi.on("get", "/adr?status=signed", [
    { id: "adr1", title: "Use shared hosting", reference_number: "ADR-7" },
  ]);
  mockApi.on("get", "/arb", [
    { id: "arb1", title: "Hosting review", status: "conditional", in_force: true },
    { id: "arb2", title: "Replaced review", status: "approved", in_force: false },
    { id: "arb3", title: "Refused review", status: "rejected", in_force: true },
  ]);
});

describe("BenefitFormDialog", () => {
  it("creates a financial cost saving anchored to an initiative", async () => {
    const { user, dialog, onSaved } = render(null);
    expect(within(dialog).getByText("New benefit")).toBeInTheDocument();
    const save = within(dialog).getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    await user.type(within(dialog).getByLabelText(/^Title/), "Hosting");
    // A title alone is not enough: the benefit needs an anchor.
    expect(within(dialog).getByText(/Name a governing decision/)).toBeInTheDocument();
    expect(save).toBeDisabled();
    await user.click(within(dialog).getByRole("button", { name: "pick Delivering initiatives" }));
    await choose(dialog, "Attribution", "Direct");
    await user.clear(within(dialog).getByLabelText("Currency"));
    await user.type(within(dialog).getByLabelText("Currency"), "eur");
    expect(within(dialog).getByText("Per year")).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("Planned amount"), "1200");
    await user.type(within(dialog).getByLabelText(/^Baseline/), "9000");
    await user.type(within(dialog).getByLabelText("Expected fiscal year"), "2027");
    await user.type(within(dialog).getByLabelText("Method and assumptions"), "Quotes");
    await user.click(within(dialog).getByRole("button", { name: "pick Affected cards" }));
    await user.click(save);
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "post",
        path: "/benefits",
        body: {
          title: "Hosting",
          description: null,
          initiatives: [{ card_id: "Delivering initiatives-id", classification: "direct" }],
          affected: ["Affected cards-id"],
          decision_kind: null,
          decision_id: null,
          benefit_type: "cost_saving",
          currency: "EUR",
          recurrence: "annual",
          planned_amount: 1200,
          baseline_amount: 9000,
          counterfactual_amount: null,
          counterfactual_note: null,
          method_note: "Quotes",
          expected_fiscal_year: 2027,
        },
      }),
    );
    expect(onSaved).toHaveBeenCalledWith({ id: "new" });
  });

  it("creates a cost avoidance anchored to a signed decision record", async () => {
    const { user, dialog } = render(null);
    await user.type(within(dialog).getByLabelText(/^Title/), "Avoid licence");
    await choose(dialog, "Benefit type", "Cost avoidance");
    await choose(dialog, "Recurrence", "One-time");
    await user.type(within(dialog).getByLabelText(/^Counterfactual cost/), "700");
    await user.type(within(dialog).getByLabelText("What was avoided"), "New licence");
    await choose(dialog, "Governing decision", "Signed decision record");
    await choose(dialog, "Decision", "ADR-7 Use shared hosting");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual(
        expect.objectContaining({
          method: "post",
          path: "/benefits",
          body: expect.objectContaining({
            benefit_type: "cost_avoidance",
            recurrence: "one_time",
            counterfactual_amount: 700,
            counterfactual_note: "New licence",
            decision_kind: "adr",
            decision_id: "adr1",
          }),
        }),
      ),
    );
  });

  it("creates a KPI-measured outcome tied to an approved review, and a qualitative one", async () => {
    const { user, dialog } = render(null);
    await user.type(within(dialog).getByLabelText(/^Title/), "Faster onboarding");
    await choose(dialog, "Benefit type", "Productivity");
    expect(within(dialog).getByText(/Non-financial outcomes carry no amount/)).toBeInTheDocument();
    expect(within(dialog).queryByLabelText("Currency")).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "pick KPI card" }));
    await choose(dialog, "Governing decision", "Approved architecture review");
    await choose(dialog, "Decision", "Hosting review");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual({
        method: "post",
        path: "/benefits",
        body: {
          title: "Faster onboarding",
          description: null,
          initiatives: [],
          affected: [],
          decision_kind: "arb",
          decision_id: "arb1",
          benefit_type: "productivity",
          measurement: "kpi",
          kpi_card_id: "KPI card-id",
        },
      }),
    );

    mockApi.calls.length = 0;
    await choose(dialog, "How it is measured", "Qualitative (assessed)");
    expect(within(dialog).queryByRole("button", { name: "pick KPI card" })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(mockApi.calls).toContainEqual(
        expect.objectContaining({
          body: expect.objectContaining({ measurement: "qualitative" }),
        }),
      ),
    );
    expect(mockApi.calls[0].body).not.toHaveProperty("kpi_card_id");
  });

  it("offers only the decision kinds the user may read", async () => {
    const { dialog } = render(null, userWith("adr.view"));
    fireEvent.mouseDown(within(dialog).getByLabelText("Governing decision"));
    const options = await screen.findAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual(["None", "Signed decision record"]);
  });

  it("edits a planned benefit and shows a save error", async () => {
    mockApi.fail("patch", "/benefits/b1", 422, "Nope");
    const { user, dialog, onSaved, onClose } = render(benefit({}));
    expect(within(dialog).getByText("Edit benefit")).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^Title/)).toHaveValue("Cheaper hosting");
    expect(within(dialog).getByLabelText("Planned amount")).toHaveValue(1000);
    expect(within(dialog).queryByText("Per year")).not.toBeInTheDocument();
    expect(within(dialog).getByText("Cloud move")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText("PATCH /benefits/b1 failed")).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
    expect(mockApi.calls[0].body).toMatchObject({
      title: "Cheaper hosting",
      description: "Move to shared hosting",
      initiatives: [{ card_id: "i1", classification: "direct" }],
      currency: "USD",
      recurrence: "one_time",
      planned_amount: 1000,
      baseline_amount: 5000,
      method_note: "Invoices",
      expected_fiscal_year: 2027,
    });
    expect(mockApi.calls[0].body).not.toHaveProperty("benefit_type");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("locks the financial basis of a validated benefit", async () => {
    const { user, dialog } = render(benefit({ status: "validated" }));
    expect(within(dialog).getByText(/Finance validated the financial basis/)).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Planned amount")).toBeDisabled();
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mockApi.calls).toHaveLength(1));
    expect(mockApi.calls[0].body).not.toHaveProperty("planned_amount");
  });

  it("keeps a decision kind the form does not offer", async () => {
    const { user, dialog } = render(
      benefit({
        benefit_type: "non_financial",
        measurement: "kpi",
        kpi_card: { id: "k1", name: "NPS", type: "KPI" },
        initiatives: [],
        decision: { kind: "rationalization", id: "r1" },
      }),
    );
    expect(within(dialog).getByText(/governing decision recorded on this benefit is kept/))
      .toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mockApi.calls).toHaveLength(1));
    const body = mockApi.calls[0].body as Record<string, unknown>;
    expect(body).not.toHaveProperty("decision_kind");
    expect(body.kpi_card_id).toBe("k1");
  });

  it("reloads an existing ADR anchor when edited", async () => {
    const { dialog } = render(benefit({ decision: { kind: "adr", id: "adr1" }, initiatives: [] }));
    await waitFor(() =>
      expect(within(dialog).getByLabelText("Decision")).toHaveTextContent("ADR-7 Use shared hosting"),
    );
    expect(within(dialog).queryByText(/Name a governing decision/)).not.toBeInTheDocument();
  });
});
