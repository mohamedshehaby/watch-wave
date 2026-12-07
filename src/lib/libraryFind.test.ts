import { describe, expect, it } from "vitest";
import { RATED_SORTS, isFiltered, parseLibraryFind } from "@/lib/libraryFind";

describe("parseLibraryFind", () => {
  it("keeps valid values, trimming q", () => {
    expect(parseLibraryFind({ q: "  dune ", type: "tv", sort: "title", page: "3" })).toEqual({
      q: "dune",
      type: "tv",
      sort: "title",
    });
  });

  it.each([
    ["nothing", {}],
    ["no object at all", null],
    ["blank and default values", { q: "   ", sort: "added" }],
    ["unknown values", { type: "person", sort: "popularity" }],
    ["repeated params", { q: ["a", "b"], type: ["tv", "tv"], sort: ["title"] }],
    ["non-strings", { q: { contains: "a" }, type: 1, sort: {} }],
    ["a rating sort off the Rated tab", { sort: "rating" }],
  ])("drops %s", (_name, raw) => {
    expect(parseLibraryFind(raw)).toEqual({});
  });

  it("drops one bad value without losing the rest", () => {
    expect(parseLibraryFind({ q: "dune", type: "nope", sort: "oldest" })).toEqual({ q: "dune", sort: "oldest" });
  });

  it("accepts the rating sorts on the Rated tab", () => {
    expect(parseLibraryFind({ sort: "rating" }, RATED_SORTS)).toEqual({ sort: "rating" });
    expect(parseLibraryFind({ sort: "rating-asc" }, RATED_SORTS)).toEqual({ sort: "rating-asc" });
  });

  it("cuts q at 100 characters without splitting an emoji, and removes NUL, which Postgres refuses", () => {
    expect(parseLibraryFind({ q: "x".repeat(150) }).q).toBe("x".repeat(100));
    expect(parseLibraryFind({ q: "x".repeat(99) + "🎬🎬" }).q).toBe("x".repeat(99) + "🎬");
    expect(parseLibraryFind({ q: "a\0b" }).q).toBe("ab");
    expect(parseLibraryFind({ q: "\0" })).toEqual({});
  });
});

it("isFiltered ignores a sort alone", () => {
  expect([{}, { sort: "title" as const }, { q: "a" }, { type: "tv" as const }].map(isFiltered)).toEqual([
    false, false, true, true,
  ]);
});
