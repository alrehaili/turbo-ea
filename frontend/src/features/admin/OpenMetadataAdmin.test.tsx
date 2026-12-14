import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/client")>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } };
});

import { api, ApiError } from "@/api/client";
import OpenMetadataAdmin from "./OpenMetadataAdmin";

const ORIGIN = "https://catalog.example.test";
const CONN = {
  id: "c1",
  provider: "openmetadata",
  name: "Demo catalog",
  base_url: ORIGIN,
  origin_allowed: true,
  has_credentials: true,
  scope: [
    { id: "s1", fqn: "demo_svc.demo_db.app", name: "app", database_id: "d1", database_fqn: "demo_svc.demo_db", service_id: "v1", service_fqn: "demo_svc" },
  ],
  timeout_seconds: 15,
  max_tables: 50,
  hard_max_tables: 150,
  enabled: true,
  last_check_at: "2026-12-13T09:00:00Z",
  last_check_status: "ok",
  last_check_error: null,
  api_version: "2.1.1",
};
const DISCOVERY = {
  databases: [
    {
      database: { id: "d1", fqn: "demo_svc.demo_db", name: "demo_db" },
      service: { id: "v1", fqn: "demo_svc" },
      schemas: [
        { id: "s1", fqn: "demo_svc.demo_db.app", name: "app" },
        { id: "s2", fqn: "demo_svc.demo_db.audit", name: "audit" },
      ],
    },
  ],
};

let origins: string[];
let conns: unknown[];
beforeEach(() => {
  origins = [ORIGIN];
  conns = [CONN];
  vi.mocked(api.get).mockReset().mockImplementation(async (p: string) => {
    if (p.endsWith("/origins")) return { origins, hard_max_tables: 150 };
    if (p.endsWith("/discover")) return DISCOVERY;
    if (p === "/admin/catalog-connections") return conns;
    throw new Error(`unexpected GET ${p}`);
  });
  vi.mocked(api.post).mockReset().mockResolvedValue({});
  vi.mocked(api.patch).mockReset().mockResolvedValue({});
  vi.mocked(api.delete).mockReset().mockResolvedValue({});
});

describe("OpenMetadataAdmin", () => {
  it("shows a connection's server, stored-token state, version, health and scope — never a token", async () => {
    render(<OpenMetadataAdmin />);
    const card = await screen.findByTestId("om-connection");
    expect(within(card).getByText("Demo catalog")).toBeInTheDocument();
    expect(within(card).getByText(ORIGIN)).toHaveAttribute("dir", "ltr");
    expect(within(card).getByText(/Bot token: stored/)).toBeInTheDocument();
    expect(within(card).getByText("2.1.1")).toBeInTheDocument();
    expect(within(card).getByText("Healthy")).toBeInTheDocument();
    expect(within(card).getByText("demo_svc.demo_db.app")).toBeInTheDocument();
  });

  it("explains that the operator must allow a server, and offers no Add", async () => {
    origins = [];
    conns = [];
    render(<OpenMetadataAdmin />);
    expect(await screen.findByTestId("om-no-origins")).toHaveTextContent("CATALOG_ALLOWED_ORIGINS");
    expect(screen.getByRole("button", { name: /Add connection$/ })).toBeDisabled();
    expect(await screen.findByTestId("om-empty")).toBeInTheDocument();
  });

  it("creates a connection from the allowed server list with a token, which is required", async () => {
    conns = [];
    const user = userEvent.setup();
    render(<OpenMetadataAdmin />);
    await screen.findByTestId("om-empty");
    await user.click(screen.getByRole("button", { name: /Add connection$/ }));
    const dialog = await screen.findByRole("dialog");
    const save = within(dialog).getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    await user.type(within(dialog).getByTestId("om-token"), "  secret-value  ");
    expect(within(dialog).getByTestId("om-token")).toHaveAttribute("type", "password");
    await user.click(save);
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/admin/catalog-connections", {
        name: "OpenMetadata",
        base_url: ORIGIN,
        timeout_seconds: 15,
        max_tables: 50,
        enabled: true,
        token: "secret-value",
      }),
    );
  });

  it("edits without resending the token when the field is left empty, and refuses a cap above the server's", async () => {
    const user = userEvent.setup();
    render(<OpenMetadataAdmin />);
    await user.click(await screen.findByRole("button", { name: /Edit$/ }));
    const dialog = await screen.findByRole("dialog");
    const max = within(dialog).getByRole("spinbutton", { name: "Tables per diagram" });
    await user.clear(max);
    await user.type(max, "151");
    expect(within(dialog).getByRole("button", { name: "Save" })).toBeDisabled();
    await user.clear(max);
    await user.type(max, "80");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(api.patch).toHaveBeenCalled());
    const [path, body] = vi.mocked(api.patch).mock.calls[0] as [string, Record<string, unknown>];
    expect(path).toBe("/admin/catalog-connections/c1");
    expect(body.max_tables).toBe(80);
    expect("token" in body).toBe(false);
  });

  it("shows the server's error message when a save is refused", async () => {
    vi.mocked(api.patch).mockRejectedValue(new ApiError("x", 403, { code: "CATALOG_EGRESS_DENIED", message: "Server not allowed." }));
    const user = userEvent.setup();
    render(<OpenMetadataAdmin />);
    await user.click(await screen.findByRole("button", { name: /Edit$/ }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText("Server not allowed.")).toBeInTheDocument();
  });

  it("tests the connection and reports the version or the failure", async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ ok: true, api_version: "2.1.1", error: null });
    const user = userEvent.setup();
    render(<OpenMetadataAdmin />);
    await user.click(await screen.findByRole("button", { name: /Test connection$/ }));
    expect(await screen.findByText("Connected to OpenMetadata 2.1.1.")).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith("/admin/catalog-connections/c1/test", {});
    vi.mocked(api.post).mockResolvedValueOnce({ ok: false, api_version: null, error: { message: "Unauthorized." } });
    await user.click(screen.getByRole("button", { name: /Test connection$/ }));
    expect(await screen.findByText("Connection check failed. Unauthorized.")).toBeInTheDocument();
  });

  it("chooses schemas from what the server lists and saves their ids", async () => {
    const user = userEvent.setup();
    render(<OpenMetadataAdmin />);
    await user.click(await screen.findByRole("button", { name: /Choose schemas$/ }));
    const dialog = await screen.findByRole("dialog");
    const app = await within(dialog).findByRole("checkbox", { name: "app" });
    expect(app).toBeChecked();
    await user.click(within(dialog).getByRole("checkbox", { name: "audit" }));
    await user.click(app);
    await user.click(within(dialog).getByRole("button", { name: "Save schemas" }));
    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith("/admin/catalog-connections/c1", { scope_schema_ids: ["s2"] }),
    );
  });

  it("switches a connection off, and deletes one only after confirming", async () => {
    const user = userEvent.setup();
    render(<OpenMetadataAdmin />);
    const card = await screen.findByTestId("om-connection");
    await user.click(within(card).getByRole("checkbox", { name: "Enabled" }));
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith("/admin/catalog-connections/c1", { enabled: false }));
    await user.click(within(card).getByRole("button", { name: /Delete$/ }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Demo catalog");
    expect(api.delete).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith("/admin/catalog-connections/c1"));
  });

  it("marks a connection whose server is no longer allowed and one that failed its check", async () => {
    conns = [{ ...CONN, origin_allowed: false, last_check_status: "failed", last_check_error: "Unreachable." }];
    render(<OpenMetadataAdmin />);
    const card = await screen.findByTestId("om-connection");
    expect(within(card).getByText("Server no longer allowed")).toBeInTheDocument();
    expect(within(card).getByText("Check failed")).toBeInTheDocument();
    expect(within(card).getByText("Unreachable.")).toBeInTheDocument();
  });
});
