import { describe, expect, it } from "vitest";
import { parseDiscoverQuery } from "@/lib/discoverQuery";

const CURRENT_YEAR = new Date().getFullYear();

describe("parseDiscoverQuery", () => {
  it("defaults page to 1 and sort to popularity when nothing is given", () => {
    expect(parseDiscoverQuery({}, "movie")).toEqual({ page: 1, sort: "popularity" });
  });

  it("reads every valid field", () => {
    expect(
      parseDiscoverQuery(
        { page: "3", sort: "newest", year: "1999", rating: "7", lang: "ja" },
        "movie",
      ),
    ).toEqual({ page: 3, sort: "newest", year: 1999, minRating: 7, language: "ja" });
  });

  it("drops invalid values instead of throwing, keeping the defaults", () => {
    expect(
      parseDiscoverQuery(
        { page: "0", sort: "alphabetical", year: "1234", rating: "12", lang: "qq" },
        "movie",
      ),
    ).toEqual({ page: 1, sort: "popularity" });
  });

  it("drops a year past next year and a non-numeric year", () => {
    expect(parseDiscoverQuery({ year: String(CURRENT_YEAR + 5) }, "movie").year).toBeUndefined();
    expect(parseDiscoverQuery({ year: "abc" }, "movie").year).toBeUndefined();
    expect(parseDiscoverQuery({ year: String(CURRENT_YEAR + 1) }, "movie").year).toBe(
      CURRENT_YEAR + 1,
    );
  });

  it("accepts status for tv only", () => {
    expect(parseDiscoverQuery({ status: "ended" }, "tv").status).toBe("ended");
    expect(parseDiscoverQuery({ status: "ended" }, "movie").status).toBeUndefined();
    expect(parseDiscoverQuery({ status: "cancelled" }, "tv").status).toBeUndefined();
  });

  it("takes the first value when Next hands it a repeated param", () => {
    expect(parseDiscoverQuery({ sort: ["rating", "newest"] }, "movie").sort).toBe("rating");
  });

  it("clamps page to TMDB's 500-page ceiling by dropping anything above it", () => {
    expect(parseDiscoverQuery({ page: "501" }, "movie").page).toBe(1);
    expect(parseDiscoverQuery({ page: "500" }, "movie").page).toBe(500);
  });
  it("keeps services only when it is exactly mine, for movies and series", () => {
    expect(parseDiscoverQuery({ services: "mine" }, "movie").services).toBe("mine");
    expect(parseDiscoverQuery({ services: "mine" }, "tv").services).toBe("mine");
    expect(parseDiscoverQuery({ services: ["mine", "yes"] }, "tv").services).toBe("mine");
    for (const services of ["yes", "", "MINE", ["yes", "mine"]]) {
      expect(parseDiscoverQuery({ services }, "movie").services).toBeUndefined();
    }
  });

  it("parses services without touching the other fields", () => {
    expect(parseDiscoverQuery({ services: "mine", sort: "newest", page: "2" }, "movie")).toEqual({
      page: 2,
      sort: "newest",
      services: "mine",
    });
    expect(parseDiscoverQuery({ services: "yes", sort: "newest" }, "movie")).toEqual({ page: 1, sort: "newest" });
  });
});
