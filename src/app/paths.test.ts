import { describe, expect, it } from "vitest";
import { paths } from "@/app/paths";

describe("paths", () => {
  it("builds the password reset and verification routes, encoding the token", () => {
    expect(paths.forgotPassword()).toBe("/auth/forgot");
    expect(paths.resetPassword("abc_-9")).toBe("/auth/reset?token=abc_-9");
    expect(paths.verifyEmail("a b")).toBe("/auth/verify?token=a%20b");
  });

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
    expect(paths.search()).toBe("/search");
    expect(paths.movieGenre(28)).toBe("/movies/genre/28");
    expect(paths.movieGenre(28, { page: 2 })).toBe("/movies/genre/28?page=2");
    expect(paths.seriesGenre(18)).toBe("/series/genre/18");
  });

  it("builds genre routes with discover filters in a fixed key order", () => {
    expect(
      paths.movieGenre(28, { sort: "newest", year: 1999, minRating: 7, language: "ja", page: 2 }),
    ).toBe("/movies/genre/28?sort=newest&year=1999&rating=7&lang=ja&page=2");
    expect(paths.seriesGenre(18, { sort: "rating", status: "ended" })).toBe(
      "/series/genre/18?sort=rating&status=ended",
    );
    expect(paths.seriesGenre(18, { sort: "rating", status: "ended", services: "mine", page: 3 })).toBe(
      "/series/genre/18?sort=rating&status=ended&services=mine&page=3",
    );
    expect(paths.movieGenre(28, { services: "mine" })).toBe("/movies/genre/28?services=mine");
    // The default sort and page 1 are omitted so a reset produces a clean URL.
    expect(paths.movieGenre(28, { sort: "popularity", page: 1 })).toBe("/movies/genre/28");
  });

  it("builds the trending route", () => {
    expect(paths.trending()).toBe("/trending");
    expect(paths.trending({ type: "movie", window: "week" })).toBe(
      "/trending?type=movie&window=week",
    );
    expect(paths.trending({ type: "person" })).toBe("/trending?type=person");
    expect(paths.trending({ window: "week", page: 3 })).toBe("/trending?window=week&page=3");
    expect(paths.trending({ page: 1 })).toBe("/trending");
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
    expect(paths.profiles("where-to-watch")).toBe("/profiles#where-to-watch");
    expect(paths.profiles("preferences")).toBe("/profiles#preferences");
    expect(paths.profiles("public-profile")).toBe("/profiles#public-profile");
    expect(paths.welcome()).toBe("/welcome");
    expect(paths.favorites()).toBe("/favorites");
  });

  it("builds the upcoming episodes route", () => {
    expect(paths.upcoming()).toBe("/upcoming");
  });

  it("builds the following route", () => {
    expect(paths.following()).toBe("/following");
  });

  it("builds the history route, omitting all time and page 1", () => {
    expect(paths.history()).toBe("/history");
    expect(paths.history({ page: 1 })).toBe("/history");
    expect(paths.history({ page: 3 })).toBe("/history?page=3");
    expect(paths.history({ year: 2025 })).toBe("/history?year=2025");
    expect(paths.history({ year: 2025, page: 2 })).toBe("/history?year=2025&page=2");
  });

  it("builds the notes route, encoding the search and omitting a blank one and page 1", () => {
    expect(paths.notes()).toBe("/notes");
    expect(paths.notes({ q: "", page: 1 })).toBe("/notes");
    expect(paths.notes({ page: 2 })).toBe("/notes?page=2");
    expect(paths.notes({ q: "100% & more", page: 3 })).toBe("/notes?q=100%25%20%26%20more&page=3");
  });

  it("builds the popular people route with an optional page", () => {
    expect(paths.people()).toBe("/people");
    expect(paths.people(1)).toBe("/people");
    expect(paths.people(4)).toBe("/people?page=4");
  });

  it("builds the watchlist route, omitting the default tab and page 1", () => {
    expect(paths.watchlist()).toBe("/watchlist");
    expect(paths.watchlist("watchlist")).toBe("/watchlist");
    expect(paths.watchlist("watched")).toBe("/watchlist?tab=watched");
    expect(paths.watchlist("rated")).toBe("/watchlist?tab=rated");
    expect(paths.watchlist("watchlist", 1)).toBe("/watchlist");
    expect(paths.watchlist("watchlist", 3)).toBe("/watchlist?page=3");
    expect(paths.watchlist("watched", 2)).toBe("/watchlist?tab=watched&page=2");
    expect(paths.watchlist("watchlist", 2, { services: "mine" })).toBe("/watchlist?services=mine&page=2");
    expect(paths.watchlist("watchlist", 1, { services: "mine" })).toBe("/watchlist?services=mine");
    expect(paths.watchlist(undefined, undefined, {})).toBe("/watchlist");
  });

  it("builds the pick route, with its filters in a fixed order", () => {
    expect(paths.pick()).toBe("/pick");
    expect(paths.pick({ services: "mine", time: 90 })).toBe("/pick?time=90&services=mine");
    expect(paths.pick({ genre: "Sci-Fi & Fantasy", type: "tv" })).toBe("/pick?type=tv&genre=Sci-Fi+%26+Fantasy");
  });

  it("builds the stats route, omitting the default year", () => {
    expect(paths.stats()).toBe("/stats");
    expect(paths.stats(2025)).toBe("/stats?year=2025");
    expect(paths.stats("all")).toBe("/stats?year=all");
  });

  it("builds the import page and the library export route", () => {
    expect(paths.importLibrary()).toBe("/import");
    expect(paths.exportLibrary()).toBe("/api/export");
  });

  it("builds the lists index and a list page, omitting page 1", () => {
    expect(paths.lists()).toBe("/lists");
    expect(paths.list("ckabc123")).toBe("/lists/ckabc123");
    expect(paths.list("ckabc123", 1)).toBe("/lists/ckabc123");
    expect(paths.list("ckabc123", 3)).toBe("/lists/ckabc123?page=3");
  });

  it("builds a shared list's public link, omitting page 1", () => {
    const token = "AbC-_0123456789abcdefghijklmnopqrstuvwxyzAB";
    expect(paths.sharedList(token)).toBe(`/l/${token}`);
    expect(paths.sharedList(token, 1)).toBe(`/l/${token}`);
    expect(paths.sharedList(token, 3)).toBe(`/l/${token}?page=3`);
  });

  it("builds a public profile's link", () => {
    expect(paths.publicProfile("AbC-_0123456789abcdefghijklmnopqrstuvwxyzAB")).toBe("/u/AbC-_0123456789abcdefghijklmnopqrstuvwxyzAB");
  });

  it("builds a calendar feed's link", () => {
    expect(paths.calendarFeed("AbC-_0123456789abcdefghijklmnopqrstuvwxyzAB")).toBe("/cal/AbC-_0123456789abcdefghijklmnopqrstuvwxyzAB");
  });
});
