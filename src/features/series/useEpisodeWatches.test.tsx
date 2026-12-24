import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/actions/episodes", () => ({
  getWatchedEpisodes: vi.fn(),
  setEpisodeWatched: vi.fn(),
  setSeasonWatched: vi.fn(),
}));
vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: vi.fn() }));
const saveFailedToast = vi.hoisted(() => vi.fn());
vi.mock("@/features/common/saveFailedToast", () => ({ useSaveFailedToast: () => saveFailedToast }));

import {
  getWatchedEpisodes,
  setEpisodeWatched,
  setSeasonWatched,
} from "@/lib/actions/episodes";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useEpisodeWatches } from "./useEpisodeWatches";
import { episodeKey } from "./episodeKey";

const SHOW = 1399;
const signedIn = { user: { id: "u1" }, isLoading: false, error: null };
let client: QueryClient;
let invalidate: MockInstance<QueryClient["invalidateQueries"]>;

function setup() {
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => useEpisodeWatches(SHOW), { wrapper });
}

async function readyHook() {
  const hook = setup();
  await waitFor(() => expect(hook.result.current.ready).toBe(true));
  return hook;
}

beforeEach(() => {
  vi.clearAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  invalidate = vi.spyOn(client, "invalidateQueries");
  vi.mocked(useCurrentUser).mockReturnValue(signedIn as never);
  vi.mocked(getWatchedEpisodes).mockResolvedValue([{ seasonNumber: 1, episodeNumber: 2 }]);
});

describe("episodeKey", () => {
  it("joins season and episode", () => expect(episodeKey(1, 2)).toBe("1:2"));
});

describe("useEpisodeWatches", () => {
  it.each([
    [{ user: null, isLoading: false, error: null }],
    [{ user: undefined, isLoading: true, error: null }],
  ])("stays not-ready and never calls the action when signed out (%j)", async (state) => {
    vi.mocked(useCurrentUser).mockReturnValue(state as never);
    const { result } = setup();
    await new Promise((r) => setTimeout(r, 20));
    expect(result.current.ready).toBe(false);
    expect(getWatchedEpisodes).not.toHaveBeenCalled();
  });

  it("exposes the watched set once the query resolves", async () => {
    const { result } = await readyHook();
    expect(getWatchedEpisodes).toHaveBeenCalledWith(SHOW);
    expect(Array.from(result.current.watched)).toEqual(["1:2"]);
  });

  it("marks an episode optimistically, before the action resolves", async () => {
    vi.mocked(setEpisodeWatched).mockReturnValue(new Promise(() => {}));
    const { result } = await readyHook();
    act(() => result.current.setEpisode(1, 3, true));
    await waitFor(() => expect(result.current.watched.has("1:3")).toBe(true));
    expect(setEpisodeWatched).toHaveBeenCalledWith({
      showId: SHOW, seasonNumber: 1, episodeNumber: 3, watched: true,
    });
  });

  it("marks and unmarks a whole season optimistically", async () => {
    vi.mocked(setSeasonWatched).mockReturnValue(new Promise(() => {}));
    const { result } = await readyHook();
    act(() => result.current.setSeason(1, [1, 2, 3], true));
    await waitFor(() => expect(["1:1", "1:2", "1:3"].every((k) => result.current.watched.has(k))).toBe(true));
    expect(setSeasonWatched).toHaveBeenCalledWith({
      showId: SHOW, seasonNumber: 1, episodeNumbers: [1, 2, 3], watched: true,
    });
    act(() => result.current.setSeason(1, [1, 2, 3], false));
    await waitFor(() => expect(["1:1", "1:2", "1:3"].some((k) => result.current.watched.has(k))).toBe(false));
  });

  it("sends a season of more than 500 episodes in chunks the action accepts", async () => {
    vi.mocked(setSeasonWatched).mockResolvedValue({ count: 500 });
    const { result } = await readyHook();
    const numbers = Array.from({ length: 1225 }, (_, i) => i + 1);
    act(() => result.current.setSeason(1, numbers, true));
    await waitFor(() => expect(setSeasonWatched).toHaveBeenCalledTimes(3));
    expect(vi.mocked(setSeasonWatched).mock.calls.map(([input]) => input.episodeNumbers.length)).toEqual([500, 500, 225]);
  });

  it("keeps other seasons when a season is toggled", async () => {
    vi.mocked(getWatchedEpisodes).mockResolvedValue([
      { seasonNumber: 1, episodeNumber: 2 },
      { seasonNumber: 2, episodeNumber: 1 },
    ]);
    vi.mocked(setSeasonWatched).mockReturnValue(new Promise(() => {}));
    const { result } = await readyHook();
    act(() => result.current.setSeason(1, [1, 2, 3], true));
    await waitFor(() => expect(result.current.watched.has("1:3")).toBe(true));
    expect(result.current.watched.has("2:1")).toBe(true);
  });

  it("keeps existing episodes when one more is marked", async () => {
    vi.mocked(setEpisodeWatched).mockReturnValue(new Promise(() => {}));
    const { result } = await readyHook();
    act(() => result.current.setEpisode(1, 3, true));
    await waitFor(() => expect(result.current.watched.has("1:3")).toBe(true));
    expect(result.current.watched.has("1:2")).toBe(true);
  });

  it("an in-flight read cannot overwrite a quick episode-then-season pair", async () => {
    const stale = [{ seasonNumber: 1, episodeNumber: 2 }];
    let resolveStale!: (v: typeof stale) => void;
    vi.mocked(setEpisodeWatched).mockReturnValue(new Promise(() => {}));
    vi.mocked(setSeasonWatched).mockReturnValue(new Promise(() => {}));
    const { result } = await readyHook();
    vi.mocked(getWatchedEpisodes).mockReturnValue(new Promise((r) => (resolveStale = r)));
    void client.refetchQueries({ queryKey: ["episode-watches"] });
    await waitFor(() => expect(getWatchedEpisodes).toHaveBeenCalledTimes(2));
    act(() => result.current.setEpisode(1, 3, true));
    act(() => result.current.setSeason(2, [1], true));
    await waitFor(() => expect(result.current.watched.has("2:1")).toBe(true));
    await act(async () => {
      resolveStale(stale);
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(Array.from(result.current.watched).sort()).toEqual(["1:2", "1:3", "2:1"]);
  });

  it("does not refetch while another edit is still in flight, so a confirmed edit cannot bounce the pending one", async () => {
    let resolveA!: (v: { watched: boolean }) => void;
    vi.mocked(setEpisodeWatched)
      .mockReturnValueOnce(new Promise((r) => (resolveA = r)))
      .mockReturnValueOnce(new Promise(() => {}));
    const { result } = await readyHook();
    act(() => result.current.setEpisode(1, 3, true));
    act(() => result.current.setEpisode(1, 4, true));
    await waitFor(() => expect(result.current.watched.has("1:4")).toBe(true));
    await act(async () => {
      resolveA({ watched: true });
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(getWatchedEpisodes).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();
    expect(result.current.watched.has("1:4")).toBe(true);
  });

  it("refetches and refreshes the router cache once the last edit is confirmed", async () => {
    vi.mocked(setSeasonWatched).mockResolvedValue({ count: 2 });
    const { result } = await readyHook();
    act(() => result.current.setSeason(1, [1, 2], true));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(getWatchedEpisodes).toHaveBeenCalledTimes(2);
  });

  it("two hook instances, interleaved edits, one error result: one refetch and one refresh in total", async () => {
    let resolveA!: (v: { watched: boolean } | { error: "unauthenticated" }) => void;
    let resolveB!: (v: { watched: boolean }) => void;
    vi.mocked(setEpisodeWatched)
      .mockReturnValueOnce(new Promise((r) => (resolveA = r)))
      .mockReturnValueOnce(new Promise((r) => (resolveB = r)));
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const a = renderHook(() => useEpisodeWatches(SHOW), { wrapper });
    const b = renderHook(() => useEpisodeWatches(SHOW), { wrapper });
    await waitFor(() => expect(a.result.current.ready && b.result.current.ready).toBe(true));
    const reads = vi.mocked(getWatchedEpisodes).mock.calls.length;
    act(() => a.result.current.setEpisode(1, 3, true));
    act(() => b.result.current.setEpisode(1, 4, true));
    await act(async () => {
      resolveB({ watched: true }); // success first, while A is still pending
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(refresh).not.toHaveBeenCalled();
    await act(async () => {
      resolveA({ error: "unauthenticated" }); // the last to settle is the error one
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(vi.mocked(getWatchedEpisodes).mock.calls.length - reads).toBe(1);
  });

  it("refetches for a different signed-in user", async () => {
    const { rerender } = await readyHook();
    expect(getWatchedEpisodes).toHaveBeenCalledTimes(1);
    vi.mocked(useCurrentUser).mockReturnValue({ user: { id: "u2" }, isLoading: false, error: null } as never);
    rerender();
    await waitFor(() => expect(getWatchedEpisodes).toHaveBeenCalledTimes(2));
  });

  // The initial list resolves once; every later fetch hangs, so only the
  // snapshot restore (never a refetch) can remove the optimistic key.
  function freezeAfterFirstFetch() {
    vi.mocked(getWatchedEpisodes)
      .mockReset()
      .mockResolvedValueOnce([{ seasonNumber: 1, episodeNumber: 1 }])
      .mockReturnValue(new Promise(() => {}));
  }

  async function failAndExpectSnapshot(fail: () => void) {
    freezeAfterFirstFetch();
    const { result } = await readyHook();
    act(() => result.current.setEpisode(1, 3, true));
    await waitFor(() => expect(result.current.watched.has("1:3")).toBe(true));
    fail();
    await waitFor(() => expect(result.current.watched.has("1:3")).toBe(false));
    expect(Array.from(result.current.watched)).toEqual(["1:1"]);
  }

  it("rolls back when the action rejects", async () => {
    let reject!: (e: Error) => void;
    vi.mocked(setEpisodeWatched).mockReturnValue(new Promise((_, r) => (reject = r)));
    await failAndExpectSnapshot(() => reject(new Error("db down")));
    expect(saveFailedToast).toHaveBeenCalledTimes(1);
  });

  it("rolls back when the action answers unauthenticated", async () => {
    let resolve!: (v: { error: "unauthenticated" }) => void;
    vi.mocked(setEpisodeWatched).mockReturnValue(new Promise((r) => (resolve = r)));
    await failAndExpectSnapshot(() => resolve({ error: "unauthenticated" }));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["user"] });
    expect(saveFailedToast).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });
});
