import { describe, expect, it } from "vitest";
import {
  PALETTE_RESULT_LIMIT, SEARCH_ALL_ROW_KEY, buildPaletteRows, moveActiveIndex,
} from "@/features/search/paletteRows";
import type { SearchHit } from "@/lib/types";

const movieHit = (id: number): SearchHit => ({
  kind: "movie", mediaType: "movie", id, title: "The Matrix", overview: "",
  posterPath: "/m.jpg", backdropPath: null, releaseDate: "1999-03-30", rating: 8.2, genres: [],
});
const tvHit = (id: number): SearchHit => ({
  kind: "tv", mediaType: "tv", id, title: "The Matrix Series", overview: "",
  posterPath: null, backdropPath: null, releaseDate: "2003-01-05", rating: 7, genres: [],
});
const personHit = (id: number): SearchHit => ({
  kind: "person", id, name: "Keanu Reeves", profilePath: "/k.jpg",
  knownForDepartment: "Acting", knownFor: ["The Matrix"],
});

describe("buildPaletteRows", () => {
  it("builds a row per hit with href, year and kind label", () => {
    const rows = buildPaletteRows([movieHit(603), tvHit(1), personHit(6384)], "matrix");
    expect(rows.slice(0, 3)).toEqual([
      {
        key: "movie-603", href: "/movies/603", title: "The Matrix", subtitle: "1999",
        kindLabel: "movie", imageUrl: "https://image.tmdb.org/t/p/w342/m.jpg",
      },
      {
        key: "tv-1", href: "/series/1", title: "The Matrix Series", subtitle: "2003",
        kindLabel: "tv", imageUrl: null,
      },
      {
        key: "person-6384", href: "/people/6384", title: "Keanu Reeves", subtitle: "Acting",
        kindLabel: "person", imageUrl: "https://image.tmdb.org/t/p/w185/k.jpg",
      },
    ]);
  });

  it("always ends with a 'Search all results' row pointing at /search", () => {
    const rows = buildPaletteRows([movieHit(603)], "  matrix  ");
    const last = rows[rows.length - 1];
    expect(last.key).toBe(SEARCH_ALL_ROW_KEY);
    expect(last.href).toBe("/search?q=matrix");
    // The palette words the row ("Search all results for …"); the row carries the trimmed query.
    expect(last.title).toBe("matrix");
    expect(last.kindLabel).toBe("");
  });

  it("keeps the search-all row even when there are no hits", () => {
    const rows = buildPaletteRows([], "zzzz");
    expect(rows).toHaveLength(1);
    expect(rows[0].key).toBe(SEARCH_ALL_ROW_KEY);
  });

  it("caps hits at PALETTE_RESULT_LIMIT, not counting the search-all row", () => {
    expect(PALETTE_RESULT_LIMIT).toBe(8);
    const hits = Array.from({ length: 20 }, (_, i) => movieHit(i + 1));
    expect(buildPaletteRows(hits, "matrix")).toHaveLength(PALETTE_RESULT_LIMIT + 1);
  });

  it("returns no rows at all for a blank query", () => {
    expect(buildPaletteRows([movieHit(603)], "   ")).toEqual([]);
    expect(buildPaletteRows([], "")).toEqual([]);
  });

  it("leaves the year empty when a hit has no release date", () => {
    const undated = { ...movieHit(603), releaseDate: "" };
    expect(buildPaletteRows([undated], "matrix")[0].subtitle).toBe("");
  });
});

describe("moveActiveIndex", () => {
  it("moves within range", () => {
    expect(moveActiveIndex(0, 1, 3)).toBe(1);
    expect(moveActiveIndex(2, -1, 3)).toBe(1);
  });

  it("wraps in both directions", () => {
    expect(moveActiveIndex(2, 1, 3)).toBe(0);
    expect(moveActiveIndex(0, -1, 3)).toBe(2);
  });

  it("stays at 0 for an empty list", () => {
    expect(moveActiveIndex(0, 1, 0)).toBe(0);
    expect(moveActiveIndex(0, -1, 0)).toBe(0);
  });
});
