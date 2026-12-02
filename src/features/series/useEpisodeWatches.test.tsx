import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";

vi.mock("@/lib/actions/episodes", () => ({
  getWatchedEpisodes: vi.fn(),
  setEpisodeWatched: vi.fn(),
  setSeasonWatched: vi.fn(),
}));
vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: vi.fn() }));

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

  it("rolls back when the action rejects", async () => {
    vi.mocked(setEpisodeWatched).mockRejectedValue(new Error("db down"));
    const { result } = await readyHook();
    act(() => result.current.setEpisode(1, 3, true));
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.watched.has("1:3")).toBe(false);
  });

  it("rolls back when the action answers unauthenticated", async () => {
    vi.mocked(setEpisodeWatched).mockResolvedValue({ error: "unauthenticated" });
    const { result } = await readyHook();
    act(() => result.current.setEpisode(1, 3, true));
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.watched.has("1:3")).toBe(false);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["user"] });
  });
});
