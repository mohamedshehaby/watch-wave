import { afterEach, describe, expect, it, vi } from "vitest";
import collectionFixture from "./__fixtures__/collection-531241.json";
import movieGenres from "./__fixtures__/genres-movie.json";
import { getCollection, mapCollection } from "@/lib/tmdb/collections";
import type { RawCollection, RawMovieSummary } from "@/lib/tmdb/types.raw";

const rawCollection = collectionFixture as RawCollection;
const genreMap = new Map<number, string>(movieGenres.genres.map((g) => [g.id, g.name]));

afterEach(() => vi.unstubAllGlobals());

describe("mapCollection", () => {
  it("maps top-level fields and every part through mapMovieSummary", () => {
    const collection = mapCollection(rawCollection, genreMap);
    expect(collection.id).toBe(rawCollection.id);
    expect(collection.name).toBe(rawCollection.name);
    expect(collection.overview).toBe(rawCollection.overview);
    expect(collection.posterPath).toBe(rawCollection.poster_path);
    expect(collection.backdropPath).toBe(rawCollection.backdrop_path);
    expect(collection.parts).toHaveLength(rawCollection.parts.length);
    for (const part of collection.parts) expect(part.mediaType).toBe("movie");
  });

  it("sorts parts by releaseDate ascending regardless of input order", () => {
    const shuffled: RawCollection = { ...rawCollection, parts: [...rawCollection.parts].reverse() };
    const collection = mapCollection(shuffled, genreMap);
    const dates = collection.parts.map((p) => p.releaseDate);
    expect(dates).toEqual([...dates].sort((a, b) => a.localeCompare(b)));
  });

  it("resolves genre names through the given genre map", () => {
    const withGenre: RawMovieSummary = { ...rawCollection.parts[0], genre_ids: [28] };
    const raw: RawCollection = { ...rawCollection, parts: [withGenre] };
    expect(mapCollection(raw, genreMap).parts[0].genres).toEqual([genreMap.get(28)]);
  });
});

describe("getCollection", () => {
  it("fetches the genre map and the collection, in that order of independence", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      const body = url.includes("/genre/movie/list") ? movieGenres : rawCollection;
      return { ok: true, status: 200, json: async () => body };
    });
    vi.stubGlobal("fetch", fetchMock);
    const collection = await getCollection(531241);
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("/collection/531241"))).toBe(true);
    expect(collection.parts).toHaveLength(rawCollection.parts.length);
  });
});
