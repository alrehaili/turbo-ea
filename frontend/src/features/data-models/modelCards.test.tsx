/** The link between a Data Model card and its designer model, from both sides. */
import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));
vi.mock("@/components/CardPicker", () => import("@/test/govorgReports").then((m) => m.cardPickerModule()));
vi.mock("@/components/UserMultiSelect", () => import("@/test/govorgReports").then((m) => m.userPickerModule()));

import DataModelSection from "@/features/cards/sections/DataModelSection";
import i18n from "@/i18n";
import { mockApi } from "@/test/apiMock";
import { choose, named, press, tables } from "@/test/govorgReports";
import { withMetamodel } from "@/test/hooks";
import { renderWithProviders, userWith } from "@/test/render";
import type { Card, CardType, DmForCard, DmModelSummary, DmTraceCell } from "@/types";
import ModelCardControl from "./ModelCardControl";
import ModelTraceDialog from "./ModelTraceDialog";

const say = (key: string, o?: Record<string, unknown>) => String(i18n.t(`diagrams:dataModels.${key}`, o));
const CARD = { id: "c1", name: "Licences", type: "DataModel" } as Card;
const MODEL: DmModelSummary = {
  id: "m1",
  name: "Licensing",
  kind: "logical",
  architecture_state: "none",
  status: "draft",
  description: null,
  revision: 1,
  updated_at: null,
  access: "open",
  my_access: "manage",
};
const FOR_CARD: DmForCard = { is_model_card: true, model: null, restricted: false, provenance: null, can_link: true, relationships: [] };
const onChanged = vi.fn();
const calls = (method: "post" | "put" | "patch" | "delete") => mockApi.callsOf(method).map((c) => [c.path, c.body]);

beforeEach(() => {
  mockApi.reset();
  onChanged.mockClear();
  withMetamodel([{ key: "DataModel", label: "Data Model", fields_schema: [] } as unknown as CardType]);
  mockApi.on("put", /./, {});
  mockApi.on("patch", /./, {});
  mockApi.on("delete", /./, {});
});

describe("on the card", () => {
  const open = (answer: Partial<DmForCard>, card = CARD) => {
    mockApi.on("get", "/data-models/for-card/c1", { ...FOR_CARD, ...answer });
    return renderWithProviders(<DataModelSection card={card} onChanged={onChanged} />, {
      routes: [{ path: "/" }, { path: "/data-models/:id", element: <p>designer</p> }],
    });
  };

  it("creates its model and opens the designer", async () => {
    mockApi.on("post", "/data-models", { ...MODEL, id: "new" });
    const { user } = open({});
    expect(await screen.findByText(say("cardLink.notLinked"))).toBeInTheDocument();
    await press(user, say("cardLink.createModel"));
    await choose(user, say("kindLabel"), say("kind.physical"));
    await choose(user, say("setup.architectureState"), say("setup.states.target"));
    await press(user, say("create"));
    expect(await screen.findByText("designer")).toBeInTheDocument();
    expect(calls("post")).toEqual([["/data-models", { name: "Licences", kind: "physical", architecture_state: "target", card_id: "c1" }]]);
  });

  it("links a free model the reader may change, and says when that is refused", async () => {
    mockApi.on("get", "/data-models", [
      MODEL,
      { ...MODEL, id: "m2", name: "Taken", card: { id: "x", name: "X", type: "DataModel", status: "ACTIVE" } },
      { ...MODEL, id: "m3", name: "Read only", my_access: "view" },
    ]);
    mockApi.fail("put", /./, 409, "Taken meanwhile");
    const { user } = open({});
    await user.click(await screen.findByRole("button", { name: named(say("cardLink.linkModel")) }));
    expect(screen.getByRole("button", { name: named(say("cardLink.link")) })).toBeDisabled();
    await user.click(screen.getByRole("combobox"));
    expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual(["Licensing"]);
    await user.click(screen.getByRole("option"));
    await press(user, say("cardLink.link"));
    expect(await within(screen.getByRole("dialog")).findByRole("alert")).toBeInTheDocument();
    expect(onChanged).not.toHaveBeenCalled();
    mockApi.on("put", /./, {});
    await press(user, say("cardLink.link"));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(calls("put")[1]).toEqual(["/data-models/m1/card", { card_id: "c1" }]);
    await waitFor(() => expect(mockApi.callsOf("get", "/data-models/for-card/c1")).toHaveLength(2));
  });

  it("shows the model it has, its published revision and where it was read from", async () => {
    mockApi.on("get", "/data-models/m1/trace", { rows: [], total: 0, truncated: false });
    const { user } = open({
      model: { ...MODEL, published_revision: 3, standing: "approved", architecture_state: "current" },
      provenance: { provider: "openmetadata", connection: "Catalog", fetched_at: "2026-12-01T00:00:00Z" },
    });
    expect(await screen.findByRole("link", { name: say("release.published", { n: 3 }) })).toHaveAttribute("href", "/data-models/m1/revisions/3");
    expect(screen.getByText(say("cardLink.readFrom", { connection: "Catalog", date: "01 Dec 2026" }))).toBeInTheDocument();
    expect(screen.getByText(say("cardLink.openDesigner")).closest("a")).toHaveAttribute("href", "/data-models/m1");
    expect(screen.queryByRole("button", { name: named(say("cardLink.createModel")) })).toBeNull();
    await user.click(screen.getByText(say("cardLink.trace.open")));
    expect(await screen.findByText(say("cardLink.trace.empty"))).toBeInTheDocument();
  });

  it("a model the reader may not open says only that", async () => {
    open({ restricted: true });
    expect(await screen.findByText(say("cardLink.restricted"))).toBeInTheDocument();
    expect(screen.queryByText(say("cardLink.notLinked"))).toBeNull();
    expect(screen.queryByRole("button", { name: named(say("cardLink.createModel")) })).toBeNull();
  });

  it("a card that models describe lists them; any other card shows nothing", async () => {
    const view = open({ is_model_card: false, relationships: [{ type: "unheard", outgoing: true, card: { id: "c9", name: "Tables", type: "DataModel" }, count: 2 }] }, { ...CARD, type: "DataObject" });
    expect(await screen.findByRole("link", { name: "Tables" })).toHaveAttribute("href", "/cards/c9");
    expect(document.body).toHaveTextContent(say("cardLink.entities", { n: 2 }));
    view.unmount();
    open({ is_model_card: false }, { ...CARD, type: "DataObject" });
    await waitFor(() => expect(mockApi.callsOf("get")).toHaveLength(2));
    expect(document.body.textContent).toBe("");
  });
});

describe("the trace", () => {
  const cell = (change: Partial<DmTraceCell>): DmTraceCell => ({ model: { id: "m1", name: "Model", state: "current" }, entity_id: "e", name: "Licence", pinned_revision: null, latest_revision: null, issue: null, ...change });
  const open = () => renderWithProviders(<ModelTraceDialog modelId="m1" onClose={vi.fn()} />);

  it("shows each chain with its version, its problems and its source", async () => {
    mockApi.on("get", "/data-models/m1/trace", {
      rows: [
        {
          conceptual: cell({}),
          logical: cell({ name: null, pinned_revision: 2, latest_revision: 4, issue: "pin_outdated" }),
          physical: cell({
            namespace: "lic",
            name: "licence",
            untyped_columns: 3,
            model: { id: "m3", name: "Tables", state: "observed" },
            source: { fqn: "db.lic.licence", provider: "x", connection: "Catalog", fetched_at: "2026-12-01T00:00:00Z" },
          }),
        },
        { conceptual: cell({}), logical: null, physical: null },
      ],
      total: 9,
      truncated: true,
    });
    open();
    await screen.findByText("lic.licence");
    expect(tables()[0].slice(1)).toEqual([
      [
        "LicenceModel",
        `${say("setup.missingEntity")}Model${say("cardLink.trace.pinned", { n: 2 })}${say("cardLink.trace.issue.pin_outdated", { n: 4 })}`,
        `lic.licenceTables · ${say("reverse.observed")}${say("cardLink.trace.untyped", { n: 3 })}db.lic.licence · Catalog · 01 Dec 2026`,
      ],
      ["LicenceModel", say("cardLink.trace.none"), say("cardLink.trace.none")],
    ]);
    expect(screen.getByText(say("cardLink.trace.truncated", { n: 2, total: 9 }))).toBeInTheDocument();
  });

  it("says when it cannot be read", async () => {
    mockApi.fail("get", "/data-models/m1/trace", 500);
    open();
    expect(await screen.findByText(/failed/)).toBeInTheDocument();
  });
});

describe("in the designer", () => {
  const open = (model: Partial<DmModelSummary>, canEdit = true, user = userWith("data_models.edit")) =>
    renderWithProviders(<ModelCardControl model={{ ...MODEL, ...model }} canEdit={canEdit} onChanged={onChanged} />, { user });
  const LINKED = { card: { id: "c1", name: "Licences", type: "DataModel", status: "ACTIVE" } };
  const stateMenu = () => document.querySelector("[aria-haspopup=menu]");

  it("sets the state, and sends nothing for the same one", async () => {
    const { user } = open({});
    await user.click(stateMenu() as Element);
    await user.click(screen.getByRole("menuitem", { name: say("setup.states.none") }));
    expect(calls("patch")).toEqual([]);
    await user.click(stateMenu() as Element);
    await user.click(screen.getByRole("menuitem", { name: say("setup.states.target") }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(calls("patch")).toEqual([["/data-models/m1", { architecture_state: "target" }]]);
  });

  it.each([
    ["an observed model", { architecture_state: "observed" as const }],
    ["a published model", { published_revision: 1 }],
  ])("the state of %s is an approval", (_, model) => {
    const view = open(model);
    expect(stateMenu()).toBeNull();
    view.unmount();
    open(model, true, userWith("data_models.publish"));
    expect(stateMenu()).not.toBeNull();
  });

  it("a reader changes neither state nor card", () => {
    open(LINKED, false, userWith("*"));
    expect(stateMenu()).toBeNull();
    expect(screen.getByRole("link")).toHaveAttribute("href", "/cards/c1");
    expect(screen.queryByTitle(say("cardLink.unlink"))).toBeNull();
  });

  it("links a chosen card or makes one", async () => {
    const { user } = open({});
    await press(user, say("cardLink.link"));
    expect(screen.getByRole("button", { name: named(say("cardLink.linkSelected")) })).toBeDisabled();
    await press(user, `pick ${say("cardLink.card")}`);
    await press(user, say("cardLink.linkSelected"));
    await waitFor(() => expect(calls("put")).toEqual([["/data-models/m1/card", { card_id: "picked-card" }]]));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await press(user, say("cardLink.link"));
    await press(user, say("cardLink.createCard"));
    await waitFor(() => expect(calls("put")[1]).toEqual(["/data-models/m1/card", { card_id: null }]));
  });

  it("unlinks after asking, and keeps the window open when refused", async () => {
    mockApi.fail("delete", /./, 409, "x");
    const { user } = open(LINKED);
    await user.click(screen.getByTitle(say("cardLink.unlink")));
    expect(screen.getByText(say("cardLink.unlinkHelp"))).toBeInTheDocument();
    await press(user, say("cardLink.unlink"));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    mockApi.on("delete", /./, {});
    await press(user, say("cardLink.unlink"));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(calls("delete").map((c) => c[0])).toEqual(["/data-models/m1/card", "/data-models/m1/card"]);
  });

  it("offers no card where the metamodel has no such type", () => {
    withMetamodel([]);
    open({});
    expect(screen.queryByRole("button", { name: named(say("cardLink.link")) })).toBeNull();
  });
});
