/**
 * The Create Card form's layout and gates: a searchable type picker grouped by
 * layer with recently used types first; Name right after Type; required fields
 * at the top that block Create until filled; a hint listing similar existing
 * cards; the optional fields behind "More details"; and the end-of-life box
 * saying what it is for.
 *
 * `EolLinkDialog`, `VendorField` and `TagPicker` are stubbed — each has its
 * own tests.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));
vi.mock("@/components/EolLinkSection", () => ({ EolLinkDialog: () => null }));
vi.mock("@/components/VendorField", () => ({ default: () => null }));
vi.mock("@/components/TagPicker", () => ({ default: () => null }));

import CreateCardDialog from "./CreateCardDialog";
import { mockApi } from "@/test/apiMock";
import { hookState, withMetamodel } from "@/test/hooks";
import {
  cardPage,
  makeCard,
  makeCardType,
  makeField,
  makeSection,
  makeSubtype,
} from "@/test/fixtures/metamodel";
import { wrapWithProviders } from "@/test/render";
import { RECENT_CARD_TYPES_KEY } from "@/lib/recentCardTypes";

const APP = makeCardType({
  key: "Application",
  label: "Application",
  category: "Application",
  sort_order: 1,
  subtypes: [makeSubtype({ key: "saas", label: "SaaS", hidden_fields: ["url"] })],
  fields_schema: [
    makeSection({
      section: "Basics",
      fields: [
        makeField({ key: "criticality", label: "Criticality", type: "text", required: true }),
        makeField({ key: "flag", label: "Flag", type: "boolean", required: true }),
        makeField({ key: "level", label: "Level (auto)", type: "number", required: true, readonly: true }),
        makeField({ key: "owner", label: "Owner team", type: "text" }),
        makeField({ key: "vendor", label: "Vendor", type: "text" }),
      ],
    }),
    makeSection({
      section: "Links",
      fields: [makeField({ key: "url", label: "Website", type: "text" })],
    }),
    makeSection({
      section: "Auto",
      fields: [makeField({ key: "computed", label: "Computed", type: "number", readonly: true })],
    }),
  ],
});
const OBJ = makeCardType({ key: "Objective", label: "Objective", category: "Strategy", sort_order: 2 });
const SERVER = makeCardType({ key: "Server", label: "Server", category: "Technology", sort_order: 3 });
const LOOSE = makeCardType({ key: "Loose", label: "Loose", category: null as unknown as string });

const onClose = vi.fn();
const onCreate = vi.fn<ComponentProps<typeof CreateCardDialog>["onCreate"]>(async () => "new-id");

function renderDialog(initialType?: string) {
  const user = userEvent.setup();
  const r = render(
    wrapWithProviders(
      <CreateCardDialog open onClose={onClose} onCreate={onCreate} initialType={initialType} />,
    ),
  );
  return { ...r, user };
}

const nameBox = () => screen.getByRole("textbox", { name: /^Name/ });
const typeBox = () => screen.getByRole("combobox", { name: /^Type/ });
const createButton = () => screen.getByRole("button", { name: /^Create$/ });

beforeEach(() => {
  hookState.reset();
  mockApi.reset();
  window.localStorage.removeItem(RECENT_CARD_TYPES_KEY);
  onClose.mockClear();
  onCreate.mockReset();
  onCreate.mockImplementation(async () => "new-id");
  withMetamodel([SERVER, APP, OBJ, LOOSE]);
  mockApi.on("get", "/tag-groups", []);
  mockApi.on("get", "/metamodel/categories", []);
  mockApi.on("get", "/cards?*", cardPage([]));
});

describe("CreateCardDialog — the type picker", () => {
  it("groups the types by layer, in layer order, with the uncategorised last", async () => {
    const { user } = renderDialog();
    await user.click(typeBox());
    const listbox = await screen.findByRole("listbox");
    const headers = [...listbox.querySelectorAll(".MuiAutocomplete-groupLabel")].map((h) => h.textContent);
    expect(headers).toEqual(["Strategy", "Application", "Technology", "Other"]);
    expect(within(listbox).getAllByRole("option").map((o) => o.textContent)).toEqual([
      expect.stringContaining("Objective"),
      expect.stringContaining("Application"),
      expect.stringContaining("Server"),
      expect.stringContaining("Loose"),
    ]);
  });

  it("searches the types by name as the user types", async () => {
    const { user } = renderDialog();
    await user.type(typeBox(), "serv");
    const options = within(await screen.findByRole("listbox")).getAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual([expect.stringContaining("Server")]);
    await user.clear(typeBox());
    await user.type(typeBox(), "zzz");
    expect(await screen.findByText("No card type matches")).toBeInTheDocument();
  });

  it("lists recently used types first, but only once while searching", async () => {
    window.localStorage.setItem(RECENT_CARD_TYPES_KEY, JSON.stringify(["Server", "Gone"]));
    const { user } = renderDialog();
    await user.click(typeBox());
    const listbox = await screen.findByRole("listbox");
    expect(listbox.querySelector(".MuiAutocomplete-groupLabel")).toHaveTextContent("Recently used");
    expect(within(listbox).getAllByRole("option")[0]).toHaveTextContent("Server");
    expect(within(listbox).getAllByRole("option", { name: /Server/ })).toHaveLength(2);

    await user.type(typeBox(), "Ser");
    const searched = within(await screen.findByRole("listbox")).getAllByRole("option", { name: /Server/ });
    expect(searched).toHaveLength(1);
    await user.click(searched[0]);
    expect(typeBox()).toHaveValue("Server");
  });

  it("remembers the created type as the most recent one", async () => {
    window.localStorage.setItem(RECENT_CARD_TYPES_KEY, JSON.stringify(["Objective"]));
    const { user } = renderDialog("Server");
    fireEvent.change(nameBox(), { target: { value: "srv-01" } });
    await user.click(createButton());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(JSON.parse(window.localStorage.getItem(RECENT_CARD_TYPES_KEY)!)).toEqual(["Server", "Objective"]);
  });

  it("does not remember a type whose create failed", async () => {
    onCreate.mockRejectedValueOnce(new Error("boom"));
    const { user } = renderDialog("Server");
    fireEvent.change(nameBox(), { target: { value: "srv-01" } });
    await user.click(createButton());
    expect(await screen.findByText("boom")).toBeInTheDocument();
    expect(window.localStorage.getItem(RECENT_CARD_TYPES_KEY)).toBeNull();
  });
});

describe("CreateCardDialog — field order", () => {
  it("puts Name right after Type, before the subtype and the required fields", () => {
    renderDialog("Application");
    const order = [typeBox(), nameBox(), screen.getByRole("combobox", { name: /^Subtype/ }), screen.getByRole("textbox", { name: /^Criticality/ })];
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    const required = screen.getByTestId("required-fields");
    expect(within(required).getByText("Required fields")).toBeInTheDocument();
    expect(required.compareDocumentPosition(screen.getByRole("textbox", { name: /^Description/ })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("CreateCardDialog — required fields gate Create", () => {
  it("keeps Create off, naming what is missing, until every required field is filled", async () => {
    renderDialog("Application");
    fireEvent.change(nameBox(), { target: { value: "CRM" } });
    expect(createButton()).toBeDisabled();
    // Booleans and calculated fields are never "missing".
    expect(screen.getByRole("status")).toHaveTextContent(
      "Fill in the required fields to create the card: Criticality",
    );
    fireEvent.click(screen.getByRole("button", { name: "Go to field" }));
    expect(screen.getByRole("textbox", { name: /^Criticality/ })).toHaveFocus();

    fireEvent.change(screen.getByRole("textbox", { name: /^Criticality/ }), { target: { value: "High" } });
    expect(createButton()).toBeEnabled();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    await userEvent.setup().click(createButton());
    await waitFor(() => expect(onCreate).toHaveBeenCalled());
    expect(onCreate.mock.calls[0][0].attributes).toEqual({ criticality: "High" });
  });

  it("says nothing before a type is picked", () => {
    renderDialog();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByTestId("required-fields")).not.toBeInTheDocument();
  });
});

describe("CreateCardDialog — similar existing cards", () => {
  it("lists cards of the same type with a similar name, and opens one", async () => {
    mockApi.on("get", "/cards?*", (path) => {
      const params = new URL(path, "http://x").searchParams;
      if (params.get("search") !== "Sales") return cardPage([]);
      expect(params.get("type")).toBe("Application");
      expect(params.get("page_size")).toBe("5");
      return cardPage([
        makeCard({ id: "c1", type: "Application", name: "Salesforce" }),
        // A stale reply for another type is not offered.
        makeCard({ id: "c2", type: "Server", name: "Sales server" }),
      ]);
    });
    const { user } = renderDialog("Objective");
    fireEvent.change(nameBox(), { target: { value: "Sa" } });
    await user.click(typeBox());
    await user.click(await screen.findByRole("option", { name: /Application/ }));
    fireEvent.change(screen.getByRole("textbox", { name: /^Criticality/ }), { target: { value: "x" } });
    // Two letters search nothing.
    await new Promise((r) => setTimeout(r, 500));
    expect(screen.queryByTestId("similar-cards")).not.toBeInTheDocument();

    fireEvent.change(nameBox(), { target: { value: "Sales" } });
    const hint = await screen.findByTestId("similar-cards", {}, { timeout: 2000 });
    expect(hint).toHaveTextContent("Similar existing cards:");
    expect(within(hint).getAllByRole("link").map((a) => a.textContent)).toEqual(["Salesforce"]);
    const link = within(hint).getByRole("link", { name: "Salesforce" });
    expect(link).toHaveAttribute("href", "/cards/c1");

    // A modified click is left to the browser (a new tab).
    fireEvent.click(link, { ctrlKey: true });
    expect(onClose).not.toHaveBeenCalled();
    await user.click(link);
    expect(onClose).toHaveBeenCalled();
  });
});

describe("CreateCardDialog — More details", () => {
  it("folds away the optional, editable, visible fields by section", async () => {
    const { user } = renderDialog("Application");
    const toggle = screen.getByRole("button", { name: /More details/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("textbox", { name: /^Owner team/ })).not.toBeInTheDocument();

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    // Once above the required field of that section, once above its optional ones.
    expect(screen.getAllByText("Basics")).toHaveLength(2);
    expect(screen.getByText("Links")).toBeInTheDocument();
    // Calculated fields, the vendor text and the required fields are not repeated.
    expect(screen.queryByText("Auto")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: /^Vendor/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole("textbox", { name: /^Criticality/ })).toHaveLength(1);

    fireEvent.change(screen.getByRole("textbox", { name: /^Owner team/ }), { target: { value: "CRM team" } });
    fireEvent.change(screen.getByRole("textbox", { name: /^Criticality/ }), { target: { value: "Low" } });
    fireEvent.change(nameBox(), { target: { value: "CRM" } });
    await user.click(createButton());
    await waitFor(() => expect(onCreate).toHaveBeenCalled());
    expect(onCreate.mock.calls[0][0].attributes).toEqual({ criticality: "Low", owner: "CRM team" });
  });

  it("leaves out the fields the subtype hides, and a section left empty by it", async () => {
    const { user } = renderDialog("Application");
    await user.click(screen.getByRole("combobox", { name: /^Subtype/ }));
    await user.click(await screen.findByRole("option", { name: "SaaS" }));
    await user.click(screen.getByRole("button", { name: /More details/ }));
    expect(screen.queryByText("Links")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /^Owner team/ })).toBeInTheDocument();
  });

  it("is not offered for a type without optional fields", () => {
    renderDialog("Server");
    expect(screen.queryByRole("button", { name: /More details/ })).not.toBeInTheDocument();
  });
});

describe("CreateCardDialog — end-of-life box", () => {
  it("explains what tracking does and what the manual search is for", () => {
    withMetamodel([{ ...SERVER, key: "ITComponent", label: "IT Component" }]);
    renderDialog("ITComponent");
    expect(screen.getByText("End-of-Life Tracking")).toBeInTheDocument();
    expect(screen.getByText(/Links this card to a product on endoflife\.date/)).toBeInTheDocument();
  });
});
