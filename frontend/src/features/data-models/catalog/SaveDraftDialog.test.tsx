/**
 * Save as physical draft: preview on open, confirm, then apply with the
 * previewed hash and one idempotency key; a changed catalog re-previews.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";

vi.mock("@/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/client")>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } };
});

import { api, ApiError } from "@/api/client";
import type { DmReversePreview } from "@/types";
import SaveDraftDialog from "./SaveDraftDialog";

const SOURCE = { connection_id: "c1", schema_id: "s1", table_ids: ["t1", "t2"], closure: "none" as const };
const COUNTS = {
  tables: 4,
  selected: 1,
  closure: 0,
  boundary: 3,
  columns: 14,
  primary_keys: 1,
  alternate_keys: 0,
  relationships: 9,
  relationships_without_key: 0,
  nullability_unknown: 2,
  optionality_unknown: 1,
  key_order_unverified: 0,
  types_unmapped: 1,
};
const PREVIEW = (over: Partial<DmReversePreview> = {}): DmReversePreview => ({
  content_hash: "a".repeat(64),
  fetched_at: "2026-12-14T10:00:00+00:00",
  counts: COUNTS,
  source_findings: [],
  unsupported: ["check_constraints"],
  blocking: [],
  advisories: [],
  ...over,
});

function renderDialog(onClose = vi.fn()) {
  render(
    <MemoryRouter initialEntries={["/data-models/explore"]}>
      <Routes>
        <Route
          path="/data-models/explore"
          element={
            <SaveDraftDialog
              open
              onClose={onClose}
              source={SOURCE}
              defaultName="app (observed)"
              layout={() => ({ t1: { x: 5, y: 6 } })}
            />
          }
        />
        <Route path="/data-models/:id" element={<div data-testid="workspace" />} />
      </Routes>
    </MemoryRouter>,
  );
  return onClose;
}

beforeEach(() => {
  vi.mocked(api.post).mockReset();
});

describe("SaveDraftDialog", () => {
  it("previews on open: what the draft holds and what stays unknown", async () => {
    vi.mocked(api.post).mockResolvedValueOnce(PREVIEW());
    renderDialog();
    expect(api.post).toHaveBeenCalledWith("/data-models/reverse-engineering/preview", SOURCE);
    const counts = await screen.findByTestId("reverse-counts");
    expect(counts).toHaveTextContent("4 tables");
    expect(counts).toHaveTextContent("3 of them only referenced");
    expect(counts).toHaveTextContent("14 columns");
    expect(counts).toHaveTextContent("9 foreign keys");
    // A zero is left out.
    expect(counts.querySelector("[data-count='alternate_keys']")).toBeNull();
    const open = screen.getByTestId("reverse-open");
    expect(open).toHaveTextContent("2 columns: nullability not reported");
    expect(open).toHaveTextContent("1 foreign key: whether the parent is mandatory is unknown");
    expect(open).toHaveTextContent("1 column: native type with no logical type");
    expect(open.querySelector("[data-open='key_order_unverified']")).toBeNull();
    expect(screen.getByText(/does not report defaults/)).toBeInTheDocument();
  });

  it("saves only after the confirmation, with the previewed hash, the name and the layout", async () => {
    vi.mocked(api.post)
      .mockResolvedValueOnce(PREVIEW())
      .mockResolvedValueOnce({ id: "m-1", replayed: false });
    const onClose = renderDialog();
    const user = userEvent.setup();
    // The confirmation appears with the preview; Save stays off until it is ticked.
    const confirm = await screen.findByRole("checkbox");
    const save = screen.getByTestId("reverse-save");
    expect(save).toBeDisabled();
    await user.click(confirm);
    const name = screen.getByLabelText(/Model name/);
    await user.clear(name);
    await user.type(name, "  Orders DB  ");
    await user.type(screen.getByLabelText("Description"), "From prod");
    await user.click(save);
    expect(await screen.findByTestId("workspace")).toBeInTheDocument();
    const [path, body] = vi.mocked(api.post).mock.calls[1] as [string, Record<string, unknown>];
    expect(path).toBe("/data-models/reverse-engineering/apply");
    expect(body).toMatchObject({
      ...SOURCE,
      content_hash: "a".repeat(64),
      name: "Orders DB",
      description: "From prod",
      layout: { t1: { x: 5, y: 6 } },
    });
    expect(String(body.idempotency_key)).toMatch(/^[0-9a-f-]{36}$/);
    expect(onClose).toHaveBeenCalled();
  });

  it("needs a name", async () => {
    vi.mocked(api.post).mockResolvedValueOnce(PREVIEW());
    renderDialog();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("checkbox"));
    expect(screen.getByTestId("reverse-save")).toBeEnabled();
    await user.clear(screen.getByLabelText(/Model name/));
    expect(screen.getByTestId("reverse-save")).toBeDisabled();
  });

  it("will not save a selection that would block, and says why", async () => {
    vi.mocked(api.post).mockResolvedValueOnce(
      PREVIEW({
        blocking: [
          {
            code: "DM_NAME_INVALID",
            severity: "error",
            phase: "structural",
            message: "Entity name is empty or too long",
            object_ids: [],
            path: null,
          },
        ],
      }),
    );
    renderDialog();
    const user = userEvent.setup();
    expect(await screen.findByTestId("reverse-blocking")).toHaveTextContent("Entity name is empty or too long");
    await user.click(screen.getByRole("checkbox"));
    expect(screen.getByTestId("reverse-save")).toBeDisabled();
  });

  it("re-previews when the catalog changed, keeping the same request key", async () => {
    vi.mocked(api.post)
      .mockResolvedValueOnce(PREVIEW())
      .mockRejectedValueOnce(new ApiError("Conflict", 409, { code: "PREVIEW_STALE", message: "changed" }))
      .mockResolvedValueOnce(PREVIEW({ content_hash: "b".repeat(64) }))
      .mockResolvedValueOnce({ id: "m-2", replayed: false });
    renderDialog();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("checkbox"));
    await user.click(screen.getByTestId("reverse-save"));
    expect(await screen.findByText(/The catalog changed since this preview/)).toBeInTheDocument();
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(3));
    // The confirmation is asked again for the new content.
    await waitFor(() => expect(screen.getByRole("checkbox")).not.toBeChecked());
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByTestId("reverse-save"));
    expect(await screen.findByTestId("workspace")).toBeInTheDocument();
    const first = vi.mocked(api.post).mock.calls[1][1] as Record<string, unknown>;
    const second = vi.mocked(api.post).mock.calls[3][1] as Record<string, unknown>;
    expect(second.content_hash).toBe("b".repeat(64));
    expect(second.idempotency_key).toBe(first.idempotency_key);
  });

  it("shows a failed save and keeps the dialog open", async () => {
    vi.mocked(api.post)
      .mockResolvedValueOnce(PREVIEW())
      .mockRejectedValueOnce(new ApiError("Unprocessable", 422, { code: "DM_VALIDATION_FAILED", message: "Invalid" }));
    const onClose = renderDialog();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("checkbox"));
    await user.click(screen.getByTestId("reverse-save"));
    expect(await screen.findByTestId("reverse-error")).toHaveTextContent("Invalid");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("says when the caller may not, and offers a retry for other preview failures", async () => {
    vi.mocked(api.post).mockRejectedValueOnce(new ApiError("Forbidden", 403, { code: "forbidden" }));
    renderDialog();
    expect(await screen.findByTestId("reverse-error")).toHaveTextContent(
      "You may not create a data model from the catalog.",
    );
    vi.mocked(api.post).mockResolvedValueOnce(PREVIEW());
    await userEvent.setup().click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("reverse-counts")).toBeInTheDocument();
    expect(screen.queryByTestId("reverse-error")).toBeNull();
  });
});
