import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));

import { hookState } from "@/test/hooks";
import { makeCardType } from "@/test/fixtures/metamodel";
import type { CardType, FieldDef } from "@/types";
import QuickCreateFields, { useQuickCreate, type QuickCreate } from "./QuickCreateFields";

const field = (over: Partial<FieldDef> & { key: string }) =>
  ({ label: over.key, type: "text", required: true, ...over }) as FieldDef;
const type = (...fields: FieldDef[]): CardType =>
  makeCardType({ key: "Unit", fields_schema: [{ section: "Details", fields }] as never });

let quick: QuickCreate;
function Host({ of }: { of: CardType | undefined }) {
  quick = useQuickCreate(of);
  return <QuickCreateFields quick={quick} />;
}

beforeEach(() => hookState.reset());

describe("QuickCreateFields", () => {
  it("adds nothing to a type without mandatory fields", () => {
    const { container } = render(<Host of={type(field({ key: "note", required: false }))} />);
    expect(container).toBeEmptyDOMElement();
    expect(quick.body).toEqual({});
  });

  it("asks for the mandatory fields only, and names those still missing", () => {
    render(
      <Host
        of={type(
          field({ key: "unitType", label: "Unit type" }),
          field({ key: "headcount", label: "Headcount", type: "number" }),
          field({ key: "note", label: "Note", required: false }),
        )}
      />,
    );
    expect(screen.queryByLabelText(/Note/)).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Unit type, Headcount");

    fireEvent.change(screen.getByLabelText(/Unit type/), { target: { value: "Department" } });
    expect(screen.getByRole("status")).not.toHaveTextContent("Unit type");
    expect(quick.body).toEqual({ attributes: { unitType: "Department" } });

    // Zero is an answer.
    fireEvent.change(screen.getByLabelText(/Headcount/), { target: { value: "0" } });
    expect(screen.queryByRole("status")).toBeNull();
    expect(quick.body).toEqual({ attributes: { unitType: "Department", headcount: 0 } });
  });

  it("does not carry a value over to another type", () => {
    const { rerender } = render(<Host of={type(field({ key: "unitType", label: "Unit type" }))} />);
    fireEvent.change(screen.getByLabelText(/Unit type/), { target: { value: "Department" } });
    rerender(<Host of={type(field({ key: "code", label: "Code" }))} />);
    expect(quick.body).toEqual({});
    expect(quick.missing.map((f) => f.key)).toEqual(["code"]);
  });

  it("asks for a mandatory description, and names what only the card can hold", () => {
    const of = { ...type(), section_config: { __required: ["description", "lifecycle"] } } as CardType;
    render(<Host of={of} />);
    expect(screen.getByRole("status")).toHaveTextContent("Description, Lifecycle");
    fireEvent.change(screen.getByLabelText(/Description/), { target: { value: " Audits units " } });
    expect(screen.getByRole("status")).not.toHaveTextContent("Description");
    expect(quick.body).toEqual({ description: "Audits units" });
    expect(quick.incomplete).toBe(true);
  });

  it("ignores a requirement the type hides", () => {
    const of = {
      ...type(),
      section_config: { __required: ["description", "subtype"], description: { hidden: true } },
    } as CardType;
    const { container } = render(<Host of={of} />);
    expect(container).toBeEmptyDOMElement();
    expect(quick.incomplete).toBe(false);
  });
});
