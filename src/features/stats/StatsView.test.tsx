import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import StatsView from "@/features/stats/StatsView";
import { planFetches, type StatsRows } from "@/lib/stats";

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
const getCurrentUser = vi.fn();
vi.mock("@/lib/queries/apiAuth", () => ({ getCurrentUser: () => getCurrentUser() }));
const getStatsRows = vi.fn();
const getStatsYearRange = vi.fn();
vi.mock("@/lib/actions/stats", () => ({
  getStatsRows: (...a: unknown[]) => getStatsRows(...a),
  getStatsYearRange: () => getStatsYearRange(),
}));
const getStatsDetails = vi.fn();
vi.mock("@/lib/tmdb/statsDetails", () => ({ getStatsDetails: (...a: unknown[]) => getStatsDetails(...a) }));

// The TMDB-backed sections are async Server Components with their own tests; here they only report their props.
const seen = vi.hoisted(() => ({ details: [] as unknown[] }));
vi.mock("@/features/stats/HoursSection", () => ({
  HoursTile: (p: { details: unknown }) => {
    seen.details.push(p.details);
    return <div data-testid="hours-tile" />;
  },
  HoursNote: () => null,
}));
vi.mock("@/features/stats/GenresSection", () => ({
  default: (p: { details: unknown }) => {
    seen.details.push(p.details);
    return <div data-testid="genres" />;
  },
}));
vi.mock("@/features/stats/TopSeriesSection", () => ({
  default: (p: { details: unknown }) => {
    seen.details.push(p.details);
    return <div data-testid="top-series" />;
  },
}));
vi.mock("@/features/stats/YearSelect", () => ({
  default: (p: { value: string; years: number[] }) => (
    <div data-testid="year-select">{JSON.stringify({ value: p.value, years: p.years })}</div>
  ),
}));

const at = new Date("2026-03-01T00:00:00Z");
const empty: StatsRows = { watched: [], episodes: [], ratings: [], topRated: [], favorites: 0 };
const rating = (tmdbId: number, value: number) => ({
  mediaType: "movie", tmdbId, title: `Title ${tmdbId}`, posterPath: null, value,
});
const full: StatsRows = {
  watched: [
    { mediaType: "movie", tmdbId: 1, updatedAt: at },
    { mediaType: "movie", tmdbId: 2, updatedAt: at },
    { mediaType: "tv", tmdbId: 10, updatedAt: at },
  ],
  episodes: [
    { showId: 10, seasonNumber: 1, episodeNumber: 1, watchedAt: at },
    { showId: 10, seasonNumber: 1, episodeNumber: 2, watchedAt: at },
    { showId: 11, seasonNumber: 2, episodeNumber: 1, watchedAt: new Date("2026-05-01T00:00:00Z") },
  ],
  ratings: [9, 4],
  topRated: [rating(5, 9)],
  favorites: 4,
};
const tile = (container: HTMLElement, stat: string) =>
  container.querySelector(`[data-stat="${stat}"]`)?.getAttribute("data-value");
const yearSelect = () => JSON.parse(screen.getByTestId("year-select").textContent!);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-06-15T12:00:00Z"), toFake: ["Date"] });
  seen.details = [];
  getCurrentUser.mockResolvedValue({ id: "u1" });
  getStatsYearRange.mockResolvedValue({ oldest: 2024 });
  getStatsRows.mockResolvedValue(empty);
  getStatsDetails.mockReturnValue(new Promise(() => {}));
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("StatsView", () => {
  it("redirects signed out before reading anything", async () => {
    getCurrentUser.mockResolvedValue(null);
    await expect(StatsView({})).rejects.toThrow("REDIRECT:/auth");
    expect(getStatsRows).not.toHaveBeenCalled();
    expect(getStatsYearRange).not.toHaveBeenCalled();
  });

  it("shows one panel, no tiles and no year select for an empty library", async () => {
    getStatsYearRange.mockResolvedValue({ oldest: null });
    const { container } = render(await StatsView({}));
    expect(screen.getByText("Mark a few titles as watched and rate them to see your stats.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Browse trending titles" })).toHaveAttribute("href", "/trending");
    expect(container.querySelector("[data-stat]")).toBeNull();
    expect(screen.queryByTestId("year-select")).toBeNull();
  });

  it("says nothing was marked in the selected year and links to all time", async () => {
    render(await StatsView({ year: "2025" }));
    expect(getStatsRows).toHaveBeenCalledWith(2025);
    expect(screen.getByText("Nothing marked in 2025.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "See all time" })).toHaveAttribute("href", "/stats?year=all");
    expect(yearSelect()).toEqual({ value: "2025", years: [2026, 2025, 2024] });
  });

  it.each([undefined, "abc", "1999", "2027", ["2025", "2024"]])("opens on the current year for ?year=%j", async (year) => {
    render(await StatsView({ year }));
    expect(getStatsRows).toHaveBeenCalledWith(2026);
    expect(yearSelect().value).toBe("2026");
  });

  it("keeps a selected year outside the data's range in the select", async () => {
    render(await StatsView({ year: "2010" }));
    expect(yearSelect()).toEqual({ value: "2010", years: [2026, 2025, 2024, 2010] });
  });

  it("counts the period's rows into tiles and starts one TMDB pass shared by every TMDB-backed section", async () => {
    getStatsRows.mockResolvedValue(full);
    const { container } = render(await StatsView({}));
    expect(screen.getByText("Based on when you marked titles as watched.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "See your history" })).toHaveAttribute("href", "/history?year=2026");
    expect(tile(container, "movies")).toBe("2");
    expect(tile(container, "episodes")).toBe("3");
    expect(tile(container, "series")).toBe("2");
    expect(container.querySelector('[data-stat="series"]')?.textContent).toContain("1 finished");
    expect(tile(container, "ratings")).toBe("2");
    expect(tile(container, "favorites")).toBe("4");

    expect(getStatsDetails).toHaveBeenCalledTimes(1);
    expect(getStatsDetails).toHaveBeenCalledWith(planFetches(full));
    expect(screen.getByTestId("hours-tile")).toBeTruthy();
    expect(screen.getByTestId("genres")).toBeTruthy();
    expect(screen.getByTestId("top-series")).toBeTruthy();
    expect(new Set(seen.details).size).toBe(1);

    expect(screen.getByRole("heading", { name: "Your ratings" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "2026 month by month" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Title 5/ })).toHaveAttribute("href", "/movies/5");
  });

  it("has no month chart for all time", async () => {
    getStatsRows.mockResolvedValue(full);
    render(await StatsView({ year: "all" }));
    expect(getStatsRows).toHaveBeenCalledWith("all");
    expect(screen.queryByRole("heading", { name: /month by month/ })).toBeNull();
    expect(yearSelect().value).toBe("all");
  });

  it("hides hours, genres and top series, and calls TMDB for nothing, when only ratings exist", async () => {
    getStatsRows.mockResolvedValue({ ...empty, ratings: [9], topRated: [rating(5, 9)] });
    const { container } = render(await StatsView({}));
    expect(getStatsDetails).not.toHaveBeenCalled();
    expect(screen.queryByTestId("hours-tile")).toBeNull();
    expect(screen.queryByTestId("genres")).toBeNull();
    expect(screen.queryByTestId("top-series")).toBeNull();
    expect(tile(container, "movies")).toBe("0");
    expect(screen.getByRole("heading", { name: "Your ratings" })).toBeTruthy();
  });
});
