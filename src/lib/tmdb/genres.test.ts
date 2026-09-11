import { afterEach, describe, expect, it, vi } from "vitest";
import { getMovieGenreMap, getTvGenreMap } from "@/lib/tmdb/genres";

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
