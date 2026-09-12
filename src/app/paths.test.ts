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

  it("builds static routes", () => {
    expect(paths.home()).toBe("/");
    expect(paths.auth()).toBe("/auth");
    expect(paths.profiles()).toBe("/profiles");
    expect(paths.favorites()).toBe("/favorites");
  });

  it("builds the popular people route with an optional page", () => {
    expect(paths.people()).toBe("/people");
    expect(paths.people(1)).toBe("/people");
    expect(paths.people(4)).toBe("/people?page=4");
  });
});
