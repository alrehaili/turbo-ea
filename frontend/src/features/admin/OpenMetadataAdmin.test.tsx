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
let locked: boolean;
let conns: unknown[];
beforeEach(() => {
  origins = [ORIGIN];
  locked = true;
  conns = [CONN];
  vi.mocked(api.get).mockReset().mockImplementation(async (p: string) => {
    if (p.endsWith("/origins")) return { locked, origins, hard_max_tables: 150 };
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

  it("says when the operator has pinned the servers, and offers only those, without the switches", async () => {
    conns = [];
    const user = userEvent.setup();
    render(<OpenMetadataAdmin />);
    expect(await screen.findByTestId("om-locked")).toHaveTextContent("CATALOG_ALLOWED_ORIGINS");
    await screen.findByTestId("om-empty");
    await user.click(screen.getByRole("button", { name: /Add connection$/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByTestId("om-server")).not.toBeInTheDocument();
    expect(within(dialog).getByRole("combobox", { name: "Server" })).toHaveTextContent(ORIGIN);
  });

  describe("when the operator has not pinned the servers", () => {
    beforeEach(() => {
      locked = false;
      origins = [];
      conns = [];
    });

    it("takes a typed https address and saves it, with no warning", async () => {
      const user = userEvent.setup();
      render(<OpenMetadataAdmin />);
      await screen.findByTestId("om-empty");
      expect(screen.queryByTestId("om-locked")).not.toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: /Add connection$/ }));
      const dialog = await screen.findByRole("dialog");
      const save = within(dialog).getByRole("button", { name: "Save" });
      await user.type(within(dialog).getByTestId("om-token"), "tok");
      expect(save).toBeDisabled(); // no address yet
      await user.type(within(dialog).getByTestId("om-server"), " https://om.example:8585 ");
      expect(within(dialog).queryByTestId("om-http-warning")).not.toBeInTheDocument();
      expect(within(dialog).queryByTestId("om-localhost-warning")).not.toBeInTheDocument();
      await user.click(save);
      await waitFor(() =>
        expect(api.post).toHaveBeenCalledWith("/admin/catalog-connections", {
          name: "OpenMetadata",
          base_url: "https://om.example:8585",
          timeout_seconds: 15,
          max_tables: 50,
          enabled: true,
          token: "tok",
        }),
      );
    });

    it.each([
      "https://om.example/api/v1",
      "https://user:pw@om.example",
      "https://om.example?x=1",
      "ftp://om.example",
      "om.example",
    ])("refuses %s as an address", async (bad) => {
      const user = userEvent.setup();
      render(<OpenMetadataAdmin />);
      await screen.findByTestId("om-empty");
      await user.click(screen.getByRole("button", { name: /Add connection$/ }));
      const dialog = await screen.findByRole("dialog");
      await user.type(within(dialog).getByTestId("om-token"), "tok");
      await user.type(within(dialog).getByTestId("om-server"), bad);
      expect(within(dialog).getByText(/Enter only http\(s\):\/\/host/)).toBeInTheDocument();
      expect(within(dialog).getByRole("button", { name: "Save" })).toBeDisabled();
    });

    it("notes “Must use HTTPS” in red for http, but still saves it", async () => {
      const user = userEvent.setup();
      render(<OpenMetadataAdmin />);
      await screen.findByTestId("om-empty");
      await user.click(screen.getByRole("button", { name: /Add connection$/ }));
      const dialog = await screen.findByRole("dialog");
      await user.type(within(dialog).getByTestId("om-token"), "tok");
      await user.type(within(dialog).getByTestId("om-server"), "http://host.docker.internal:8585");
      expect(within(dialog).getByTestId("om-http-warning")).toHaveTextContent("Must use HTTPS");
      expect(within(dialog).queryByTestId("om-localhost-warning")).not.toBeInTheDocument();
      expect(within(dialog).queryByRole("checkbox", { name: /http|private/i })).not.toBeInTheDocument();
      const save = within(dialog).getByRole("button", { name: "Save" });
      expect(save).toBeEnabled();
      await user.click(save);
      await waitFor(() => expect(api.post).toHaveBeenCalled());
      const [, body] = vi.mocked(api.post).mock.calls[0] as [string, Record<string, unknown>];
      expect(body.base_url).toBe("http://host.docker.internal:8585");
    });

    it.each(["http://localhost:8585", "https://127.0.0.1:8585", "http://[[::1]:8585", "http://om.localhost"])(
      "explains that %s (typed) inside Docker is Turbo EA's own container, and still saves it",
      async (addr) => {
        const user = userEvent.setup();
        render(<OpenMetadataAdmin />);
        await screen.findByTestId("om-empty");
        await user.click(screen.getByRole("button", { name: /Add connection$/ }));
        const dialog = await screen.findByRole("dialog");
        await user.type(within(dialog).getByTestId("om-token"), "tok");
        await user.type(within(dialog).getByTestId("om-server"), addr);
        expect(within(dialog).getByTestId("om-localhost-warning")).toHaveTextContent(/host\.docker\.internal/);
        expect(within(dialog).getByRole("button", { name: "Save" })).toBeEnabled();
      },
    );

    it("edits an existing connection keeping its address", async () => {
      conns = [{ ...CONN, base_url: "http://10.0.0.5:8585" }];
      const user = userEvent.setup();
      render(<OpenMetadataAdmin />);
      await user.click(await screen.findByRole("button", { name: /Edit$/ }));
      const dialog = await screen.findByRole("dialog");
      expect(within(dialog).getByTestId("om-server")).toHaveValue("http://10.0.0.5:8585");
      expect(within(dialog).getByTestId("om-http-warning")).toBeInTheDocument();
      expect(within(dialog).queryByTestId("om-localhost-warning")).not.toBeInTheDocument();
      await user.click(within(dialog).getByRole("button", { name: "Save" }));
      await waitFor(() => expect(api.patch).toHaveBeenCalled());
      const [, body] = vi.mocked(api.patch).mock.calls[0] as [string, Record<string, unknown>];
      expect(body).toMatchObject({ base_url: "http://10.0.0.5:8585" });
      expect("allow_http" in body).toBe(false);
    });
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

  it("lays a database's schemas out in a wide, multi-column group", async () => {
    const user = userEvent.setup();
    render(<OpenMetadataAdmin />);
    await user.click(await screen.findByRole("button", { name: /Choose schemas$/ }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog.className).toMatch(/MuiDialog-paperWidthMd/);
    const group = await within(dialog).findByRole("group", { name: "demo_svc › demo_db" });
    expect(within(group).getAllByRole("checkbox")).toHaveLength(2);
    expect(within(group).getByRole("checkbox", { name: "audit" })).toBeInTheDocument();
    expect(getComputedStyle(group).display).toBe("grid");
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
