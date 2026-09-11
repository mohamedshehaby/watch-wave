import { afterEach, describe, expect, it, vi } from "vitest";
import movieCredits from "./__fixtures__/movie-credits-969681.json";
import tvCredits from "./__fixtures__/tv-credits-36109.json";
import { CAST_LIMIT, getMovieCast, getTvShowCast, mapCast, mapCastMember } from "@/lib/tmdb/credits";
import type { RawCredits } from "@/lib/tmdb/types.raw";

const rawMovie = movieCredits as RawCredits;
const rawTv = tvCredits as RawCredits;

afterEach(() => vi.unstubAllGlobals());

describe("mapCastMember", () => {
  it("maps snake_case fields and keeps a null character", () => {
    const raw = { ...rawMovie.cast[0], character: null };
    expect(mapCastMember(raw)).toEqual({
      id: raw.id, name: raw.name, character: null, profilePath: raw.profile_path, order: raw.order,
    });
  });

  it("maps a missing character to null", () => {
    const { character: _c, ...raw } = rawMovie.cast[0];
    expect(mapCastMember(raw).character).toBeNull();
  });
});

describe("mapCast", () => {
  it("sorts by order and caps at the limit", () => {
    const shuffled: RawCredits = { id: 1, cast: [...rawMovie.cast].reverse() };
    const cast = mapCast(shuffled, 3);
    expect(cast).toHaveLength(Math.min(3, rawMovie.cast.length));
    expect(cast.map((c) => c.order)).toEqual([...cast.map((c) => c.order)].sort((a, b) => a - b));
  });

  it("defaults to CAST_LIMIT", () => {
    expect(CAST_LIMIT).toBe(20);
    expect(mapCast(rawMovie).length).toBeLessThanOrEqual(20);
  });
});

describe("getters", () => {
  it("getMovieCast hits /movie/:id/credits", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => rawMovie });
    vi.stubGlobal("fetch", fetchMock);
    const cast = await getMovieCast(969681);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/movie/969681/credits");
    expect(cast[0].name).toBe(rawMovie.cast.slice().sort((a, b) => a.order - b.order)[0].name);
  });

  it("getTvShowCast hits /tv/:id/credits", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => rawTv });
    vi.stubGlobal("fetch", fetchMock);
    await getTvShowCast("36109");
    expect(String(fetchMock.mock.calls[0][0])).toContain("/tv/36109/credits");
  });
});
