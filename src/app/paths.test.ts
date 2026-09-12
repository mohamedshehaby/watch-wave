import { describe, expect, it } from "vitest";
import { paths } from "@/app/paths";

describe("paths", () => {
  it("builds list routes with and without a list", () => {
    expect(paths.movies()).toBe("/movies");
    expect(paths.movies("popular")).toBe("/movies?list=popular");
    expect(paths.series()).toBe("/series");
    expect(paths.series("on_the_air")).toBe("/series?list=on_the_air");
  });

  it("builds detail routes from string or number ids", () => {
    expect(paths.movieDetails(969681)).toBe("/movies/969681");
    expect(paths.seriesDetails("51025")).toBe("/series/51025");
    expect(paths.person(287)).toBe("/people/287");
  });

  it("builds season and episode routes", () => {
    expect(paths.season(51025, 2)).toBe("/series/51025/season/2");
    expect(paths.episode(51025, 2, 5)).toBe("/series/51025/season/2/episode/5");
  });

  it("builds search and genre routes with encoding and optional page", () => {
    expect(paths.search("star wars")).toBe("/search?q=star%20wars");
    expect(paths.search("x", 3)).toBe("/search?q=x&page=3");
    expect(paths.movieGenre(28)).toBe("/movies/genre/28");
    expect(paths.movieGenre(28, 2)).toBe("/movies/genre/28?page=2");
    expect(paths.seriesGenre(18)).toBe("/series/genre/18");
  });

  it("builds keyword and network routes", () => {
    expect(paths.keyword(9715)).toBe("/keywords/9715");
    // "movie" is the route's default type, so it is left out of the canonical URL.
    expect(paths.keyword(9715, { type: "movie" })).toBe("/keywords/9715");
    expect(paths.keyword(9715, { type: "tv" })).toBe("/keywords/9715?type=tv");
    expect(paths.keyword(9715, { type: "tv", page: 2 })).toBe("/keywords/9715?type=tv&page=2");
    expect(paths.keyword(9715, { page: 3 })).toBe("/keywords/9715?page=3");
    expect(paths.keyword("9715")).toBe("/keywords/9715");
    expect(paths.network(213)).toBe("/networks/213");
    expect(paths.network(213, 2)).toBe("/networks/213?page=2");
  });

  it("builds static routes", () => {
    expect(paths.home()).toBe("/");
    expect(paths.auth()).toBe("/auth");
    expect(paths.profiles()).toBe("/profiles");
    expect(paths.favorites()).toBe("/favorites");
  });
});
