import { describe, it, expect, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";

vi.mock("@/api/client", () => ({ api: { get: vi.fn() } }));

import { api } from "@/api/client";
import { useSegments } from "./useSegments";

// The hook keeps a process-wide cache that only a successful fetch fills, so
// the failure case runs first and the success case — which fills it — last.
describe("useSegments", () => {
  // A rethrow here used to leave an unhandled rejection behind on every page
  // that lists segments; Vitest fails the run on one, so this guards that too.
  it("keeps a failed fetch as an error instead of an unhandled rejection", async () => {
    vi.mocked(api.get).mockImplementationOnce(() => Promise.reject(new Error("boom")));
    const { result, unmount } = renderHook(() => useSegments());
    await waitFor(() => expect(result.current.error).toBe("boom"));
    expect(result.current.isLoading).toBe(false);
    expect(result.current.segments).toEqual([]);
    unmount();
  });

  it("retries after a failure and lists what the server returns", async () => {
    vi.mocked(api.get).mockResolvedValueOnce([{ id: "s1", name: "Health" }]);
    const { result } = renderHook(() => useSegments());
    await waitFor(() => expect(result.current.segments).toHaveLength(1));
    expect(result.current.segments[0]).toMatchObject({ id: "s1", name: "Health" });
    expect(result.current.error).toBeNull();
    expect(api.get).toHaveBeenCalledTimes(2);
  });
});
