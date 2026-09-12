import { afterEach, describe, expect, it, vi } from "vitest";
import { genreIdByName, getMovieGenreMap, getMovieGenres, getTvGenreMap, getTvGenres } from "@/lib/tmdb/genres";

afterEach(() => vi.unstubAllGlobals());

describe("genre maps", () => {
  it("maps movie genre ids to names", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        genres: [
          { id: 28, name: "Action" },
          { id: 12, name: "Adventure" },
        ],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const map = await getMovieGenreMap();
    expect(map.get(28)).toBe("Action");
    expect(map.get(999)).toBeUndefined();
    expect(fetchMock.mock.calls[0][0]).toContain("/genre/movie/list");
  });

  it("uses the tv endpoint for tv genres", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ genres: [{ id: 18, name: "Drama" }] }),
    });
    vi.stubGlobal("fetch", fetchMock);
    expect((await getTvGenreMap()).get(18)).toBe("Drama");
    expect(fetchMock.mock.calls[0][0]).toContain("/genre/tv/list");
  });
});

describe("genre lists", () => {
  it("getMovieGenres returns the movie genre catalogue in id/name form", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ genres: [{ id: 28, name: "Action" }, { id: 12, name: "Adventure" }] }),
    });
    vi.stubGlobal("fetch", fetchMock);
    expect(await getMovieGenres()).toEqual([{ id: 28, name: "Action" }, { id: 12, name: "Adventure" }]);
    expect(fetchMock.mock.calls[0][0]).toContain("/genre/movie/list");
  });

  it("getTvGenres uses the tv endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ genres: [{ id: 18, name: "Drama" }] }),
    });
    vi.stubGlobal("fetch", fetchMock);
    expect(await getTvGenres()).toEqual([{ id: 18, name: "Drama" }]);
    expect(fetchMock.mock.calls[0][0]).toContain("/genre/tv/list");
  });
});

describe("genreIdByName", () => {
  const genres = [{ id: 28, name: "Action" }, { id: 18, name: "Drama" }];

  it("resolves a case-insensitive match", () => {
    expect(genreIdByName("action", genres)).toBe(28);
    expect(genreIdByName("Drama", genres)).toBe(18);
  });

  it("returns undefined for a name not in the list", () => {
    expect(genreIdByName("Not A Genre", genres)).toBeUndefined();
  });
});
