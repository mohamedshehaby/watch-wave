import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/tmdb/genres", () => ({
  getMovieGenres: vi.fn(),
  getTvGenres: vi.fn(),
}));

const gate = vi.hoisted(() => ({ released: true }));
vi.mock("@/i18n/release", () => ({
  get ARABIC_RELEASED() {
    return gate.released;
  },
}));

import sitemap from "@/app/sitemap";
import { getMovieGenres, getTvGenres } from "@/lib/tmdb/genres";

const mockedMovieGenres = vi.mocked(getMovieGenres);
const mockedTvGenres = vi.mocked(getTvGenres);

beforeEach(() => {
  gate.released = true;
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://watch-wave.example");
  mockedMovieGenres.mockResolvedValue([{ id: 28, name: "Action" }]);
  mockedTvGenres.mockResolvedValue([{ id: 18, name: "Drama" }]);
});

async function urls() {
  return (await sitemap()).map((entry) => entry.url);
}

describe("sitemap", () => {
  it("lists the static routes", async () => {
    const list = await urls();
    for (const path of ["/", "/people", "/trending", "/search", "/privacy", "/terms"]) {
      expect(list).toContain(`https://watch-wave.example${path}`);
    }
  });

  it("omits bare /movies and /series, which call notFound() without ?list=", async () => {
    const list = await urls();
    expect(list).not.toContain("https://watch-wave.example/movies");
    expect(list).not.toContain("https://watch-wave.example/series");
  });

  it("lists every movie and series ?list= kind", async () => {
    const list = await urls();
    for (const kind of ["trending", "popular", "top_rated", "upcoming", "now_playing"]) {
      expect(list).toContain(`https://watch-wave.example/movies?list=${kind}`);
    }
    for (const kind of ["trending", "popular", "top_rated", "on_the_air", "airing_today"]) {
      expect(list).toContain(`https://watch-wave.example/series?list=${kind}`);
    }
  });

  it("lists a genre page per media type from the live catalogue", async () => {
    const list = await urls();
    expect(list).toContain("https://watch-wave.example/movies/genre/28");
    expect(list).toContain("https://watch-wave.example/series/genre/18");
  });

  it("still returns the static routes when the genre catalogue fetch fails", async () => {
    mockedMovieGenres.mockRejectedValue(new Error("upstream down"));
    mockedTvGenres.mockRejectedValue(new Error("upstream down"));
    const list = await urls();
    expect(list).toContain("https://watch-wave.example/");
    expect(list.some((u) => u.includes("/genre/"))).toBe(false);
  });

  it("emits no duplicate URLs and gives every entry a lastModified", async () => {
    const entries = await sitemap();
    const list = entries.map((e) => e.url);
    expect(new Set(list).size).toBe(list.length);
    expect(entries.every((e) => e.lastModified instanceof Date)).toBe(true);
  });

  it("never lists a personalised route", async () => {
    expect((await urls()).filter((u) => /\/(watchlist|favorites|profiles|auth)(\?|$)/.test(u))).toEqual([]);
  });

  it("falls back to localhost when NEXT_PUBLIC_SITE_URL is unset", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    expect(await urls()).toContain("http://localhost:3000/");
  });

  it("lists the Arabic version of every page and names both versions on each entry", async () => {
    const entries = await sitemap();
    const list = entries.map((e) => e.url);
    expect(list).toContain("https://watch-wave.example/ar");
    expect(list).toContain("https://watch-wave.example/ar/movies/genre/28");
    expect(list.filter((u) => u.includes("/ar")).length).toBe(list.length / 2);
    const home = entries.find((e) => e.url === "https://watch-wave.example/");
    expect(home?.alternates?.languages).toEqual({
      en: "https://watch-wave.example/",
      ar: "https://watch-wave.example/ar",
      "x-default": "https://watch-wave.example/",
    });
  });

  it("lists English only, with no alternates, before Arabic is released", async () => {
    gate.released = false;
    const entries = await sitemap();
    expect(entries.map((e) => e.url)).toContain("https://watch-wave.example/movies/genre/28");
    expect(entries.filter((e) => e.url.includes("/ar"))).toEqual([]);
    expect(entries.every((e) => e.alternates === undefined)).toBe(true);
  });
});
