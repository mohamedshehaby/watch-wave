import { afterEach, describe, expect, it, vi } from "vitest";
import releaseDatesFixture from "./__fixtures__/movie-release-dates-969681.json";
import contentRatingsFixture from "./__fixtures__/tv-content-ratings-51025.json";
import {
  CERTIFICATION_REGION, getMovieCertification, getTvContentRating,
  mapMovieCertification, mapTvContentRating,
} from "@/lib/tmdb/certifications";
import type { RawContentRatings, RawReleaseDates } from "@/lib/tmdb/types.raw";

const rawReleaseDates = releaseDatesFixture as RawReleaseDates;
const rawContentRatings = contentRatingsFixture as RawContentRatings;

afterEach(() => vi.unstubAllGlobals());

function stubJson(body: unknown) {
  const fn = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => body });
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("mapMovieCertification", () => {
  it("pins the region to US", () => {
    expect(CERTIFICATION_REGION).toBe("US");
  });

  it("prefers the theatrical (type 3) US entry and stores a date-only release date", () => {
    const raw: RawReleaseDates = {
      id: 1,
      results: [
        { iso_3166_1: "GB", release_dates: [{ certification: "12A", release_date: "2026-07-25T00:00:00.000Z", type: 3 }] },
        {
          iso_3166_1: "US",
          release_dates: [
            { certification: "PG-13", release_date: "2026-07-27T00:00:00.000Z", type: 1 },
            { certification: "PG-13", release_date: "2026-07-31T00:00:00.000Z", type: 3 },
          ],
        },
      ],
    };
    expect(mapMovieCertification(raw)).toEqual({ rating: "PG-13", releaseDate: "2026-07-31" });
  });

  it("falls back to the first US entry that carries a certification when there is no theatrical row", () => {
    const raw: RawReleaseDates = {
      id: 1,
      results: [
        {
          iso_3166_1: "US",
          release_dates: [
            { certification: "", release_date: "2026-01-01T00:00:00.000Z", type: 1 },
            { certification: "R", release_date: "2026-02-02T00:00:00.000Z", type: 4 },
          ],
        },
      ],
    };
    expect(mapMovieCertification(raw)).toEqual({ rating: "R", releaseDate: "2026-02-02" });
  });

  it("returns nulls when there is no US region or no certification at all", () => {
    expect(mapMovieCertification({ id: 1, results: [] })).toEqual({ rating: null, releaseDate: null });
    expect(
      mapMovieCertification({
        id: 1,
        results: [{ iso_3166_1: "US", release_dates: [{ certification: "  ", release_date: "2026-01-01T00:00:00.000Z", type: 3 }] }],
      }),
    ).toEqual({ rating: null, releaseDate: null });
  });

  it("maps the recorded fixture to a non-empty US rating", () => {
    const certification = mapMovieCertification(rawReleaseDates);
    expect(certification.rating).toBeTruthy();
    expect(certification.releaseDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("mapTvContentRating", () => {
  it("reads the US rating and never carries a date", () => {
    expect(
      mapTvContentRating({ id: 1, results: [{ iso_3166_1: "DE", rating: "16" }, { iso_3166_1: "US", rating: "TV-MA" }] }),
    ).toEqual({ rating: "TV-MA", releaseDate: null });
  });

  it("returns nulls when there is no US entry or it is blank", () => {
    expect(mapTvContentRating({ id: 1, results: [{ iso_3166_1: "DE", rating: "16" }] })).toEqual({
      rating: null, releaseDate: null,
    });
    expect(mapTvContentRating({ id: 1, results: [{ iso_3166_1: "US", rating: "" }] })).toEqual({
      rating: null, releaseDate: null,
    });
  });

  it("maps the recorded fixture", () => {
    expect(mapTvContentRating(rawContentRatings).rating).toBe(
      rawContentRatings.results.find((r) => r.iso_3166_1 === "US")?.rating ?? null,
    );
  });
});

describe("the getters", () => {
  it("hit /movie/{id}/release_dates and /tv/{id}/content_ratings", async () => {
    const movieFetch = stubJson(rawReleaseDates);
    await getMovieCertification(969681);
    expect(String(movieFetch.mock.calls[0][0])).toContain("/movie/969681/release_dates");

    const tvFetch = stubJson(rawContentRatings);
    await getTvContentRating(51025);
    expect(String(tvFetch.mock.calls[0][0])).toContain("/tv/51025/content_ratings");
  });
});
