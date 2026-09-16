import { afterEach, describe, expect, it, vi } from "vitest";
import movieCredits from "./__fixtures__/movie-credits-969681.json";
import tvCredits from "./__fixtures__/tv-credits-36109.json";
import {
  CAST_LIMIT, KEY_CREW_JOBS, KEY_CREW_LIMIT, getMovieCast, getMovieKeyCrew, getTvShowCast,
  mapCast, mapCastMember, mapCrewMember, mapKeyCrew,
} from "@/lib/tmdb/credits";
import type { RawCredits, RawCreditsWithCrew, RawCrewMember } from "@/lib/tmdb/types.raw";

const rawMovie = movieCredits as RawCredits;
const rawTv = tvCredits as RawCredits;
const rawMovieFull = movieCredits as unknown as RawCreditsWithCrew;

const crew = (over: Partial<RawCrewMember>): RawCrewMember => ({
  id: 1, name: "A Person", job: "Director", department: "Directing",
  credit_id: "c1", profile_path: null, ...over,
});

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

describe("mapKeyCrew", () => {
  it("keeps only the key jobs from the recorded credits, directors first", () => {
    const result = mapKeyCrew(rawMovieFull);
    expect(result.map((m) => m.job)).toEqual(["Director", "Writer", "Writer"]);
    expect(result[0]).toEqual({
      id: 1144604,
      name: "Destin Daniel Cretton",
      job: "Director",
      profilePath: "/wtA2EtkvCyxu4oWECzqAF7G8IZH.jpg",
    });
    expect(result.every((m) => KEY_CREW_JOBS.includes(m.job))).toBe(true);
  });

  it("orders groups by KEY_CREW_JOBS regardless of TMDB's crew order", () => {
    const raw: RawCreditsWithCrew = {
      id: 1,
      cast: [],
      crew: [
        crew({ id: 4, name: "Storyteller", job: "Story" }),
        crew({ id: 3, name: "Scribe", job: "Screenplay" }),
        crew({ id: 2, name: "Writer Person", job: "Writer" }),
        crew({ id: 1, name: "Director Person", job: "Director" }),
      ],
    };
    expect(mapKeyCrew(raw).map((m) => m.name)).toEqual([
      "Director Person", "Writer Person", "Scribe", "Storyteller",
    ]);
  });

  it("drops jobs outside the key list", () => {
    const raw: RawCreditsWithCrew = {
      id: 1,
      cast: [],
      crew: [crew({ id: 9, name: "Producer Person", job: "Producer" })],
    };
    expect(mapKeyCrew(raw)).toEqual([]);
  });

  it("keeps one row per person, ranked by their highest-ranking job", () => {
    const raw: RawCreditsWithCrew = {
      id: 1,
      cast: [],
      crew: [
        crew({ id: 7, name: "Dual Role", job: "Screenplay", credit_id: "a" }),
        crew({ id: 7, name: "Dual Role", job: "Writer", credit_id: "b" }),
      ],
    };
    expect(mapKeyCrew(raw)).toEqual([
      { id: 7, name: "Dual Role", job: "Writer", profilePath: null },
    ]);
  });

  it("caps at KEY_CREW_LIMIT", () => {
    expect(KEY_CREW_LIMIT).toBe(6);
    const raw: RawCreditsWithCrew = {
      id: 1,
      cast: [],
      crew: Array.from({ length: 10 }, (_, i) => crew({ id: i + 1, name: `W${i}`, job: "Writer" })),
    };
    expect(mapKeyCrew(raw)).toHaveLength(6);
    expect(mapKeyCrew(raw, 2)).toHaveLength(2);
  });

  it("tolerates a response with no crew array at all", () => {
    expect(mapKeyCrew({ id: 1, cast: [] } as unknown as RawCreditsWithCrew)).toEqual([]);
  });
});

describe("mapCrewMember", () => {
  it("maps snake_case fields and keeps a null photo", () => {
    expect(mapCrewMember(crew({ id: 5, name: "N", job: "Director", profile_path: null }))).toEqual({
      id: 5, name: "N", job: "Director", profilePath: null,
    });
  });
});

describe("getMovieKeyCrew", () => {
  it("hits /movie/:id/credits and returns the key crew", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => rawMovieFull });
    vi.stubGlobal("fetch", fetchMock);
    const result = await getMovieKeyCrew(969681);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/movie/969681/credits");
    expect(result).toEqual(mapKeyCrew(rawMovieFull));
  });
});
