import { afterEach, describe, expect, it, vi } from "vitest";
import movieProvidersFixture from "./__fixtures__/movie-watch-providers-969681.json";
import tvProvidersFixture from "./__fixtures__/tv-watch-providers-51025.json";
import {
  PROVIDER_REGION, getMovieProviders, getTvShowProviders, mapWatchProviders,
} from "@/lib/tmdb/providers";
import type { RawWatchProviderResponse } from "@/lib/tmdb/types.raw";

const rawMovie = movieProvidersFixture as RawWatchProviderResponse;
const rawTv = tvProvidersFixture as RawWatchProviderResponse;

afterEach(() => vi.unstubAllGlobals());

describe("mapWatchProviders", () => {
  it("returns empty lists and a null link when the region has no data at all", () => {
    expect(rawMovie.results.US).toBeUndefined();
    expect(mapWatchProviders(rawMovie)).toEqual({ link: null, flatrate: [], rent: [], buy: [] });
  });

  it("does the same when the region exists for other countries but not US", () => {
    expect(rawTv.results.US).toBeUndefined();
    expect(Object.keys(rawTv.results).length).toBeGreaterThan(0);
    expect(mapWatchProviders(rawTv)).toEqual({ link: null, flatrate: [], rent: [], buy: [] });
  });

  it("maps a populated US region and sorts each list by display_priority", () => {
    expect(PROVIDER_REGION).toBe("US");
    const raw: RawWatchProviderResponse = {
      id: 1,
      results: {
        US: {
          link: "https://www.themoviedb.org/movie/1/watch",
          flatrate: [
            { provider_id: 8, provider_name: "Netflix", logo_path: "/netflix.jpg", display_priority: 2 },
            { provider_id: 9, provider_name: "Prime Video", logo_path: "/prime.jpg", display_priority: 1 },
          ],
          buy: [
            { provider_id: 2, provider_name: "Apple TV", logo_path: "/apple.jpg", display_priority: 1 },
          ],
        },
      },
    };
    const providers = mapWatchProviders(raw);
    expect(providers.link).toBe("https://www.themoviedb.org/movie/1/watch");
    expect(providers.flatrate.map((p) => p.name)).toEqual(["Prime Video", "Netflix"]);
    expect(providers.buy).toEqual([{ id: 2, name: "Apple TV", logoPath: "/apple.jpg", priority: 1 }]);
    expect(providers.rent).toEqual([]);
  });

  it("tolerates a US region missing one or more of flatrate/rent/buy", () => {
    const raw: RawWatchProviderResponse = {
      id: 1,
      results: { US: { link: "https://example.com/watch" } },
    };
    expect(mapWatchProviders(raw)).toEqual({
      link: "https://example.com/watch", flatrate: [], rent: [], buy: [],
    });
  });
});

describe("getters", () => {
  it("getMovieProviders hits /movie/:id/watch/providers", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => rawMovie });
    vi.stubGlobal("fetch", fetchMock);
    const providers = await getMovieProviders(969681);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/movie/969681/watch/providers");
    expect(providers).toEqual({ link: null, flatrate: [], rent: [], buy: [] });
  });

  it("getTvShowProviders hits /tv/:id/watch/providers and accepts a string id", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => rawTv });
    vi.stubGlobal("fetch", fetchMock);
    await getTvShowProviders("51025");
    expect(String(fetchMock.mock.calls[0][0])).toContain("/tv/51025/watch/providers");
  });
});
