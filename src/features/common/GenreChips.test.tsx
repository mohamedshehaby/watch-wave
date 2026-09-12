import { describe, expect, it } from "vitest";
import { resolveGenreChips } from "@/features/common/GenreChips";
import type { Genre } from "@/lib/types";

const movieGenres: Genre[] = [
  { id: 28, name: "Action" },
  { id: 18, name: "Drama" },
];

describe("resolveGenreChips", () => {
  it("links a known movie genre name to /movies/genre/:id", () => {
    expect(resolveGenreChips(["Action"], "movie", movieGenres)).toEqual([
      { name: "Action", href: "/movies/genre/28" },
    ]);
  });

  it("links a known tv genre name to /series/genre/:id", () => {
    expect(resolveGenreChips(["Drama"], "tv", [{ id: 18, name: "Drama" }])).toEqual([
      { name: "Drama", href: "/series/genre/18" },
    ]);
  });

  it("matches names case-insensitively", () => {
    expect(resolveGenreChips(["action"], "movie", movieGenres)[0].href).toBe("/movies/genre/28");
  });

  it("leaves an unknown name without a href instead of dropping it", () => {
    expect(resolveGenreChips(["Made Up"], "movie", movieGenres)).toEqual([
      { name: "Made Up", href: null },
    ]);
  });

  it("preserves input order and count, including duplicates", () => {
    const result = resolveGenreChips(["Drama", "Action", "Drama"], "movie", movieGenres);
    expect(result.map((c) => c.name)).toEqual(["Drama", "Action", "Drama"]);
  });
});
