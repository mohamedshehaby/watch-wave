import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import GenresSection from "@/features/stats/GenresSection";
import TopSeriesSection from "@/features/stats/TopSeriesSection";
import TopRatedRow from "@/features/stats/TopRatedRow";
import { planFetches, type StatsRows } from "@/lib/stats";
import type { StatsDetails } from "@/lib/tmdb/statsDetails";

const at = new Date("2026-03-01T00:00:00Z");
const rows = (over: Partial<StatsRows>): StatsRows => ({ watched: [], episodes: [], ratings: [], favorites: 0, ...over });
const details = (over: Partial<Record<keyof StatsDetails, Map<unknown, unknown>>>) =>
  Promise.resolve({ movies: new Map(), shows: new Map(), seasons: new Map(), ...over } as unknown as StatsDetails);
const ep = (showId: number, episodeNumber: number) => ({ showId, seasonNumber: 1, episodeNumber, watchedAt: at });

afterEach(() => vi.restoreAllMocks());

describe("GenresSection", () => {
  const r = rows({
    watched: [
      { mediaType: "movie", tmdbId: 1, updatedAt: at },
      { mediaType: "movie", tmdbId: 2, updatedAt: at },
    ],
  });

  it("ranks the genres of the fetched titles under a heading", async () => {
    const d = details({ movies: new Map([[1, { genres: ["Drama", "Crime"] }], [2, { genres: ["Drama"] }]]) });
    render((await GenresSection({ plan: planFetches(r), details: d }))!);
    expect(screen.getByRole("heading", { name: "Favorite genres" })).toBeTruthy();
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe("Favorite genres by titles: Drama 2, Crime 1.");
  });

  it("renders nothing when no fetched title has a genre", async () => {
    const d = details({ movies: new Map([[1, { genres: [] }]]) });
    expect(await GenresSection({ plan: planFetches(r), details: d })).toBeNull();
  });

  it("renders nothing and warns when the TMDB lookups fail", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await GenresSection({ plan: planFetches(r), details: Promise.reject(new Error("down")) })).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe("TopSeriesSection", () => {
  const episodes = [ep(10, 1), ep(10, 2), ep(10, 3), ep(11, 1)];

  it("links the most watched series with their episode counts", async () => {
    const d = details({
      shows: new Map([
        [10, { id: 10, title: "Alpha", posterPath: "/a.jpg" }],
        [11, { id: 11, title: "Beta", posterPath: null }],
      ]),
    });
    render((await TopSeriesSection({ episodes, details: d }))!);
    expect(screen.getByRole("heading", { name: "Most watched series" })).toBeTruthy();
    const links = screen.getAllByRole("link");
    expect(links.map((a) => [a.getAttribute("href"), a.textContent])).toEqual([
      ["/series/10", "Alpha3 episodes"],
      ["/series/11", "Beta1 episode"],
    ]);
  });

  it("renders nothing and warns when the TMDB lookups fail", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await TopSeriesSection({ episodes, details: Promise.reject(new Error("down")) })).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe("TopRatedRow", () => {
  it("shows titles rated 9 or 10 with the viewer's rating, straight from the rating rows", () => {
    const rating = (tmdbId: number, mediaType: string, value: number) => ({
      mediaType, tmdbId, title: `T${tmdbId}`, posterPath: null, value, updatedAt: at,
    });
    render(<TopRatedRow ratings={[rating(1, "movie", 10), rating(2, "tv", 8), rating(3, "tv", 9)]} />);
    expect(screen.getByRole("heading", { name: "Your top-rated" })).toBeTruthy();
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/movies/1", "/series/3"]);
    expect(screen.getByRole("img", { name: "Your rating: 10 out of 10" })).toBeTruthy();
  });

  it("renders nothing without a 9 or 10", () => {
    const { container } = render(
      <TopRatedRow ratings={[{ mediaType: "movie", tmdbId: 1, title: "T", posterPath: null, value: 8, updatedAt: at }]} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
