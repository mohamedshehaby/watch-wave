import { describe, expect, it } from "vitest";
import { localizeHref, stripLocale, toLocale } from "./href";

describe("localizeHref", () => {
  it("leaves English hrefs exactly as paths.* built them", () => {
    for (const href of ["/", "/movies/13", "/watchlist?tab=rated&page=2", "/profiles#where-to-watch"]) {
      expect(localizeHref(href, "en")).toBe(href);
    }
  });

  it("prefixes Arabic hrefs once, keeping query and fragment", () => {
    expect(localizeHref("/", "ar")).toBe("/ar");
    expect(localizeHref("/movies/13", "ar")).toBe("/ar/movies/13");
    expect(localizeHref("/watchlist?tab=rated&page=2", "ar")).toBe("/ar/watchlist?tab=rated&page=2");
    expect(localizeHref("/profiles#where-to-watch", "ar")).toBe("/ar/profiles#where-to-watch");
    expect(localizeHref("/ar/movies/13", "ar")).toBe("/ar/movies/13");
    expect(localizeHref("/ar", "ar")).toBe("/ar");
  });

  it("does not mistake a path that merely starts with the letters for a prefix", () => {
    expect(localizeHref("/arrivals", "ar")).toBe("/ar/arrivals");
  });

  it("never prefixes routes that exist once, external URLs or relative hrefs", () => {
    for (const href of ["/api/export", "/api/search?q=a", "/cal/abc.ics", "/tuner/", "/tuner", "https://www.imdb.com/title/tt1", "?page=2", "#collection"]) {
      expect(localizeHref(href, "ar")).toBe(href);
    }
  });
});

describe("stripLocale", () => {
  it("removes a locale prefix and nothing else", () => {
    expect(stripLocale("/ar")).toBe("/");
    expect(stripLocale("/ar/movies/13")).toBe("/movies/13");
    expect(stripLocale("/movies/13")).toBe("/movies/13");
    expect(stripLocale("/arrivals")).toBe("/arrivals");
  });
});

describe("toLocale", () => {
  it("accepts a supported locale and turns anything else a client can send into English", () => {
    expect(toLocale("ar")).toBe("ar");
    expect(toLocale("en")).toBe("en");
    for (const value of ["AR", "fr", "", "ar/../x", null, undefined, 7, ["ar"], { locale: "ar" }]) {
      expect(toLocale(value)).toBe("en");
    }
  });
});
