import { afterEach, describe, expect, it, vi } from "vitest";
import movieProvidersFixture from "./__fixtures__/movie-watch-providers-969681.json";
import tvProvidersFixture from "./__fixtures__/tv-watch-providers-51025.json";
import {
  PROVIDER_REGION, getMovieProviders, getProviderCatalogue, getProviderRegions, getTvShowProviders,
  getWhereToWatch, mapServiceOffers, mapWatchProviders,
} from "@/lib/tmdb/providers";
import type { RawProviderList, RawWatchProviderResponse } from "@/lib/tmdb/types.raw";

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

describe("mapWatchProviders for another country", () => {
  it("reads the given country from the same response", () => {
    const se = mapWatchProviders(rawTv, "SE");
    expect(se.link).toBe("https://www.themoviedb.org/tv/51025-paradise-hotel/watch?locale=SE");
    expect(se.flatrate.map((p) => p.name)).toEqual(["Viaplay"]);
    expect(se.rent).toEqual([]);
    expect(se.buy).toEqual([]);
  });

  it("still defaults to US", () => {
    expect(mapWatchProviders(rawTv)).toEqual(mapWatchProviders(rawTv, "US"));
  });
});

describe("mapServiceOffers", () => {
  const p = (provider_id: number, display_priority: number) => ({
    provider_id, provider_name: `P${provider_id}`, logo_path: `/p${provider_id}.png`, display_priority,
  });
  const raw: RawWatchProviderResponse = {
    id: 1,
    results: {
      GB: {
        link: "https://www.themoviedb.org/movie/1/watch?locale=GB",
        flatrate: [p(8, 3), p(9, 1)],
        free: [p(9, 1), p(100, 4)],
        ads: [p(300, 2)],
        rent: [p(2, 1), p(10, 2)],
        buy: [p(2, 1), p(3, 5)],
      },
    },
  };

  it("finds a free, ad-supported service (Pluto TV in the fixture's SE entry)", () => {
    expect(mapServiceOffers(rawTv, "SE", [300])).toEqual([
      { id: 300, name: "Pluto TV", logoPath: "/fN4czqaMQNLeF6sSSIjGbAWzvwK.png", priority: 35 },
    ]);
  });

  it("counts flatrate, free and ads, sorted by priority, each provider once", () => {
    expect(mapServiceOffers(raw, "GB", [8, 9, 100, 300]).map((o) => o.id)).toEqual([9, 300, 8, 100]);
  });

  it("never counts rent or buy", () => {
    expect(mapServiceOffers(raw, "GB", [2, 3, 10])).toEqual([]);
  });

  it("is empty without ids, for ids the title lacks, and for a country with no entry", () => {
    expect(mapServiceOffers(raw, "GB", [])).toEqual([]);
    expect(mapServiceOffers(raw, "GB", [76])).toEqual([]);
    expect(mapServiceOffers(raw, "US", [8])).toEqual([]);
  });
});

describe("getWhereToWatch", () => {
  it("makes one cached fetch and reads the saved country plus the user's offers", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => rawTv });
    vi.stubGlobal("fetch", fetchMock);
    const result = await getWhereToWatch("tv", 51025, { region: "SE", providerIds: [300, 8] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/tv/51025/watch/providers");
    expect(result.providers.flatrate.map((x) => x.name)).toEqual(["Viaplay"]);
    expect(result.yours?.map((x) => x.name)).toEqual(["Pluto TV"]);
  });

  it("reads US and has no yours row signed out or without services", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => rawTv }));
    expect(await getWhereToWatch("tv", 51025, null)).toEqual({ providers: mapWatchProviders(rawTv), yours: null });
    expect((await getWhereToWatch("tv", 51025, { region: "SE", providerIds: [] })).yours).toBeNull();
  });
});

describe("provider lists", () => {
  const entry = (provider_id: number, name: string, display_priority: number, gb?: number) => ({
    provider_id,
    provider_name: name,
    logo_path: `/${provider_id}.png`,
    display_priority,
    display_priorities: (gb === undefined ? { US: 1 } : { GB: gb, US: 1 }) as Record<string, number>,
  });

  it("getProviderRegions returns the country codes", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        results: [
          { iso_3166_1: "GB", english_name: "United Kingdom", native_name: "United Kingdom" },
          { iso_3166_1: "SE", english_name: "Sweden", native_name: "Sverige" },
        ],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);
    expect(await getProviderRegions()).toEqual(["GB", "SE"]);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/watch/providers/regions");
  });

  it("getProviderCatalogue merges the movie and tv lists, dedupes by id and sorts by the country's priority", async () => {
    const movie: RawProviderList = {
      results: [entry(8, "Netflix", 9, 1), entry(9, "Amazon Prime Video", 2, 3), entry(2, "Apple TV Store", 1, 7)],
    };
    const tv: RawProviderList = {
      results: [entry(8, "Netflix", 9, 1), entry(337, "Disney Plus", 4, 5), entry(1, "No GB priority", 6)],
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => movie })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => tv });
    vi.stubGlobal("fetch", fetchMock);
    const catalogue = await getProviderCatalogue("GB");
    const urls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => u.includes("/watch/providers/movie") && u.includes("watch_region=GB"))).toBe(true);
    expect(urls.some((u) => u.includes("/watch/providers/tv") && u.includes("watch_region=GB"))).toBe(true);
    expect(catalogue.map((x) => [x.id, x.priority])).toEqual([[8, 1], [9, 3], [337, 5], [1, 6], [2, 7]]);
    expect(catalogue[0]).toEqual({ id: 8, name: "Netflix", logoPath: "/8.png", priority: 1 });
  });
});
