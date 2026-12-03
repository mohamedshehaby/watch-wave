import { describe, expect, it } from "vitest";
import type { MediaSummary, MediaType } from "@/lib/types";
import { ROW_SIZE, buildRows, pickSeeds } from "@/lib/becauseYouLiked";

const r = (tmdbId: number, value: number, mediaType: MediaType = "movie") => ({
  mediaType,
  tmdbId,
  title: "T" + tmdbId,
  value,
});
const f = (tmdbId: number, mediaType: MediaType = "movie") => ({
  mediaType,
  tmdbId,
  title: "T" + tmdbId,
});
const m = (id: number, mediaType: MediaType = "movie"): MediaSummary => ({
  mediaType,
  id,
  title: "T" + id,
  overview: "",
  posterPath: null,
  backdropPath: "/back.jpg",
  releaseDate: "2024-05-01",
  rating: 7.5,
  genres: [],
});
const ids = (row: { items: MediaSummary[] }) => row.items.map((i) => i.id);

describe("pickSeeds", () => {
  it("takes the two most recent ratings of 8 or more", () =>
    expect(pickSeeds([r(1, 9), r(2, 7), r(3, 8), r(4, 10)], [f(9)]).map((s) => s.tmdbId)).toEqual([1, 3]));
  it("treats exactly 8 as liked and 7 as not", () =>
    expect(pickSeeds([r(1, 7), r(2, 8)], []).map((s) => s.tmdbId)).toEqual([2]));
  it("tops up from favorites when fewer than two ratings qualify", () =>
    expect(pickSeeds([r(1, 9)], [f(5), f(6)]).map((s) => s.tmdbId)).toEqual([1, 5]));
  it("uses favorites alone when nothing is rated", () =>
    expect(pickSeeds([], [f(5), f(6), f(7)]).map((s) => s.tmdbId)).toEqual([5, 6]));
  it("never returns the same title twice", () =>
    expect(pickSeeds([r(1, 9)], [f(1), f(2)]).map((s) => s.tmdbId)).toEqual([1, 2]));
  it("keeps a movie and a series that share a tmdbId", () =>
    expect(pickSeeds([r(1, 9, "movie")], [f(1, "tv")])).toHaveLength(2));
  it("skips a favorite rated below 8", () =>
    expect(pickSeeds([r(5, 3)], [f(5), f(6)]).map((s) => s.tmdbId)).toEqual([6]));
  it("returns nothing for an empty library", () => expect(pickSeeds([], [])).toEqual([]));
  it("returns only title, mediaType and tmdbId", () =>
    expect(pickSeeds([r(1, 9)], [])).toEqual([{ mediaType: "movie", tmdbId: 1, title: "T1" }]));
});

describe("buildRows", () => {
  const A = f(100), B = f(200);
  it("drops rated or watched titles and keeps the first four survivors", () =>
    expect(ids(buildRows([{ seed: A, items: [1, 2, 3, 4, 5, 6].map((i) => m(i)) }], ["movie:2", "movie:3"])[0]))
      .toEqual([1, 4, 5, 6]));
  it("slices a row to exactly ROW_SIZE when more candidates survive", () => {
    const row = buildRows([{ seed: A, items: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => m(i)) }], [])[0];
    expect(row.items).toHaveLength(ROW_SIZE);
    expect(ids(row)).toEqual([1, 2, 3, 4]);
  });
  it("hides a row when fewer than 4 remain", () =>
    expect(buildRows([{ seed: A, items: [1, 2, 3, 4].map((i) => m(i)) }], ["movie:4"])).toEqual([]));
  it("matches the exclusion key on media type", () =>
    expect(buildRows([{ seed: A, items: [1, 2, 3, 4].map((i) => m(i)) }], ["tv:1"])).toHaveLength(1));
  it("does not repeat a title across rows", () => {
    const rows = buildRows([
      { seed: A, items: [1, 2, 3, 4].map((i) => m(i)) },
      { seed: B, items: [1, 2, 5, 6, 7, 8].map((i) => m(i)) },
    ], []);
    expect(ids(rows[1])).toEqual([5, 6, 7, 8]);
  });
  it("never recommends a seed", () =>
    expect(ids(buildRows([
      { seed: A, items: [200, 1, 2, 3, 4].map((i) => m(i)) },
      { seed: B, items: [] },
    ], [])[0])).toEqual([1, 2, 3, 4]));
  it("keeps the second row when the first is hidden", () =>
    expect(buildRows([
      { seed: A, items: [] },
      { seed: B, items: [1, 2, 3, 4].map((i) => m(i)) },
    ], []).map((row) => row.seed)).toEqual([B]));
});
