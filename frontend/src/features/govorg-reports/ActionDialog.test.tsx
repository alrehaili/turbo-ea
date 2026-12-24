import { screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));
vi.mock("@/components/CardPicker", () => import("@/test/govorgReports").then((m) => m.cardPickerModule()));
vi.mock("@/components/UserMultiSelect", () => import("@/test/govorgReports").then((m) => m.userPickerModule()));
vi.mock("@/features/reports/ReportShell", () => import("@/test/govorgReports").then((m) => m.reportShellModule()));
vi.mock("@/features/reports/MetricCard", () => import("@/test/govorgReports").then((m) => m.metricCardModule()));

import { choose, field, press } from "@/test/govorgReports";
import { renderWithProviders } from "@/test/render";
import ActionDialog, { type Action } from "./ActionDialog";

const run = vi.fn();
const onClose = vi.fn();
const onDone = vi.fn();
const ACTION: Action = {
  title: "Record it",
  help: "How to record it",
  confirm: "Record",
  fields: [
    { key: "name", label: "Name", kind: "text", required: true, initial: "Start" },
    { key: "note", label: "Note", kind: "long", help: "Optional" },
    { key: "on", label: "On", kind: "date" },
    { key: "kind", label: "Kind", kind: "choice", options: [{ value: "a", label: "First" }, { value: "b", label: "Second" }] },
    { key: "card", label: "Card", kind: "card", type: "Project" },
    { key: "person", label: "Person", kind: "user" },
  ],
  run,
};
const open = (action = ACTION) => renderWithProviders(<ActionDialog action={action} onClose={onClose} onDone={onDone} />);

beforeEach(() => {
  vi.clearAllMocks();
  run.mockResolvedValue(undefined);
});

describe("ActionDialog", () => {
  it("sends what was filled in, and null for what was left empty", async () => {
    const { user } = open();
    expect(screen.getByText("How to record it")).toBeInTheDocument();
    expect(screen.getByText("Optional")).toBeInTheDocument();
    await user.clear(field("Name"));
    await user.type(field("Name"), "  New name ");
    await choose(user, "Kind", "Second");
    await press(user, "pick Card");
    await press(user, "pick Person");
    await press(user, "Record");
    expect(run).toHaveBeenCalledWith({ name: "New name", note: null, on: null, kind: "b", card: "picked-card", person: "picked-person" });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("waits for the required fields; blanks do not count", async () => {
    const { user } = open();
    await user.clear(field("Name"));
    await user.type(field("Name"), "   ");
    expect(screen.getByRole("button", { name: "Record" })).toBeDisabled();
  });

  it("stays open with the reason when it is refused, and can be tried again", async () => {
    run.mockRejectedValueOnce(new Error("Not allowed now"));
    const { user } = open({ ...ACTION, confirm: undefined });
    await press(user, "Save");
    expect(await screen.findByRole("alert")).toHaveTextContent("Not allowed now");
    expect(onDone).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    await press(user, "Save");
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("does nothing when it is cancelled", async () => {
    const { user } = open();
    await press(user, "Cancel");
    expect(onClose).toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });
});
