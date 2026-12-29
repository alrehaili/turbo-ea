import { screen, waitFor, within } from "@testing-library/react";
import { Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
const saveBlob = vi.hoisted(() => vi.fn());
vi.mock("@/lib/fileDownload", async (actual) => ({ ...(await actual<object>()), saveBlob }));

import { mockApi } from "@/test/apiMock";
import { makeUser, renderWithProviders } from "@/test/render";
import type { AskedAssignment } from "@/types";
import MyCollectionsPage from "./MyCollectionsPage";

const MINE = "/data-collection/mine";
const ASKED: AskedAssignment = {
  id: "a1",
  round_name: "Yearly",
  message: "Please answer",
  due_date: "2027-03-31",
  unit: { id: "u1", name: "Finance" },
  type_keys: ["Application"],
  content: "current",
  status: "sent",
  comment: "Add the owners",
  days_late: 2,
  file_name: null,
  returned_at: null,
};
const page = () =>
  renderWithProviders(
    <Routes>
      <Route path="/data-collection/:id" element={<MyCollectionsPage />} />
    </Routes>,
    { route: "/data-collection/a1", user: makeUser({ permissions: {} }) },
  );

beforeEach(() => {
  mockApi.reset();
  saveBlob.mockClear();
  mockApi.on("get", "/metamodel/types", [{ key: "Application", label: "Application" }]);
  mockApi.on("get", "/metamodel/relation-types", []);
  mockApi.on("get", MINE, [ASKED]);
});

describe("what a contact is asked for", () => {
  it("shows the request, why it came back, and how late it is", async () => {
    page();
    const card = await screen.findByRole("region", { name: "Yearly: Finance" });
    expect(card).toHaveTextContent("Waiting for you");
    expect(card).toHaveTextContent("2 days late");
    expect(card).toHaveTextContent("Add the owners");
    await waitFor(() => expect(card).toHaveTextContent("Building blocks: Application"));
  });

  it("downloads the file and hands in the filled one", async () => {
    mockApi.on(
      "getRaw",
      /./,
      () => new Response("x", { headers: { "Content-Disposition": 'attachment; filename="c.xlsx"' } }),
    );
    mockApi.on("upload", "/data-collection/assignments/a1/return", { status: "returned" });
    const { user } = page();
    await user.click(await screen.findByRole("button", { name: "Download file: Finance" }));
    await waitFor(() => expect(saveBlob).toHaveBeenCalledWith(expect.anything(), "c_Finance.xlsx"));
    mockApi.on("get", MINE, [{ ...ASKED, status: "returned", file_name: "filled.xlsx" }]);
    await user.upload(screen.getByTestId("file-Finance"), new File(["x"], "filled.xlsx"));
    expect(await screen.findByText("Handed in")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Replace the file: Finance" })).toBeInTheDocument();
    expect(screen.queryByText("Add the owners")).toBeNull();
  });

  it("says why a file is refused", async () => {
    mockApi.fail("upload", /./, 422, { code: "other_assignment" });
    const { user } = page();
    await screen.findByRole("region");
    await user.upload(screen.getByTestId("file-Finance"), new File(["x"], "x.xlsx"));
    expect(await screen.findByText(/belongs to another request/)).toBeInTheDocument();
  });

  it("takes nothing after the import", async () => {
    mockApi.on("get", MINE, [{ ...ASKED, status: "imported" }]);
    page();
    const card = await screen.findByRole("region");
    expect(within(card).queryByRole("button")).toBeNull();
    expect(card).toHaveTextContent("Imported");
  });

  it("says when nothing is asked", async () => {
    mockApi.on("get", MINE, []);
    page();
    expect(await screen.findByText("Nothing is requested from you.")).toBeInTheDocument();
  });
});
