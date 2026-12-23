import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => ({ api: { get: vi.fn() } }));

const load = async () => {
  vi.resetModules();
  const { api } = await import("@/api/client");
  return { api: vi.mocked(api), ...(await import("./useFrameworkProfile")) };
};

beforeEach(() => vi.clearAllMocks());

describe("useFrameworkProfile", () => {
  it("reads the GFSA profile from the server when nothing primed it", async () => {
    const { api, useFrameworkProfile } = await load();
    api.get.mockResolvedValue({ profile: "gfsa" });
    const { result } = renderHook(() => useFrameworkProfile());
    await waitFor(() => expect(result.current.profile).toBe("gfsa"));
    expect(result.current.profileLoaded).toBe(true);
    expect(api.get).toHaveBeenCalledWith("/settings/framework-profile");
  });

  it("uses a primed value without a request and follows a later one", async () => {
    const { api, invalidateFrameworkProfile, useFrameworkProfile } = await load();
    invalidateFrameworkProfile("gfsa");
    const { result } = renderHook(() => useFrameworkProfile());
    expect(result.current.profile).toBe("gfsa");
    act(() => result.current.invalidateProfile("nora"));
    expect(result.current.profile).toBe("nora");
    expect(api.get).not.toHaveBeenCalled();
  });

  it("falls back to the standard profile when the server does not answer", async () => {
    const { api, useFrameworkProfile } = await load();
    api.get.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useFrameworkProfile());
    await waitFor(() => expect(result.current.profileLoaded).toBe(true));
    expect(result.current.profile).toBe("togaf");
  });
});
