import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

const m = vi.hoisted(() => ({ user: vi.fn(), page: vi.fn(), show: vi.fn() }));
vi.mock("@/lib/queries/apiAuth", () => ({ getCurrentUser: m.user }));
vi.mock("@/lib/actions/history", () => ({ getHistoryPage: m.page }));
vi.mock("@/lib/tmdb/series", () => ({ getTvShowDetails: m.show }));
vi.mock("@/components/Pagination", () => ({ default: ({ total }: { total: number }) => <nav>{`${total} pages`}</nav> }));
vi.mock("@/features/stats/YearSelect", () => ({
  default: (p: { value: string; years: number[]; route: string }) => (
    <div data-testid="year-select">{JSON.stringify({ value: p.value, years: p.years, route: p.route })}</div>
  ),
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
}));

import HistoryView from "@/features/history/HistoryView";

const at = (iso: string) => new Date(iso);
const full = {
  counts: [
    { day: "2026-12-10", titles: 25, shows: 2 },
    { day: "2025-11-02", titles: 1, shows: 0 },
  ],
  titles: [
    { day: "2026-12-10", mediaType: "movie", tmdbId: 603, title: "The Matrix", posterPath: "/m.jpg", at: at("2026-12-10T10:00:00Z") },
    { day: "2025-11-02", mediaType: "tv", tmdbId: 1396, title: "Breaking Bad", posterPath: null, at: at("2025-11-02T10:00:00Z") },
  ],
  shows: [
    { day: "2026-12-10", showId: 1399, episodes: 3, seasons: 1, season: 2, first: 3, last: 5, at: at("2026-12-10T12:00:00Z") },
    { day: "2026-12-10", showId: 66732, episodes: 1, seasons: 1, season: 4, first: 9, last: 9, at: at("2026-12-10T09:00:00Z") },
  ],
  totalDays: 2,
  oldest: 2025,
};
const empty = { counts: [], titles: [], shows: [], totalDays: 0, oldest: null };
const show = async (props: { year?: string | string[]; page?: number } = {}) =>
  render(await HistoryView({ page: 1, ...props }));

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-11T12:00:00Z"), toFake: ["Date"] });
  vi.spyOn(console, "warn").mockImplementation(() => {});
  m.user.mockResolvedValue({ id: "u1" });
  m.page.mockResolvedValue(full);
  m.show.mockImplementation(async (id: number) => {
    if (id === 66732) throw new Error("tmdb down");
    return { title: "Game of Thrones", posterPath: "/got.jpg" };
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("HistoryView", () => {
  it("redirects to /auth signed out, before any read", async () => {
    m.user.mockResolvedValue(null);
    await expect(show()).rejects.toThrow("redirect /auth");
    expect(m.page).not.toHaveBeenCalled();
  });

  it("defaults to all time and groups rows under absolute UTC day labels, newest first", async () => {
    const { container } = await show();
    expect(m.page).toHaveBeenCalledWith(1, "all");
    expect(screen.getByRole("heading", { level: 1, name: "Your history" })).toBeTruthy();
    expect(screen.getByText("Based on when you marked titles as watched.")).toBeTruthy();
    expect(Array.from(container.querySelectorAll("[data-history-day]")).map((s) => s.getAttribute("data-history-day"))).toEqual([
      "2026-12-10",
      "2025-11-02",
    ]);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Thu, Dec 10, 2026",
      "Sun, Nov 2, 2025",
    ]);
    expect(JSON.parse(screen.getByTestId("year-select").textContent!)).toEqual({
      value: "all", years: [2026, 2025], route: "history",
    });
    expect(screen.queryByText(/pages$/)).toBeNull();
  });

  it("collapses a show's day into one row and links a single episode to its page", async () => {
    const { container } = await show();
    const day = within(container.querySelector('[data-history-day="2026-12-10"]') as HTMLElement);
    const rows = day.getAllByRole("listitem");
    expect(rows.map((r) => r.getAttribute("data-history-entry"))).toEqual(["episodes:1399", "movie:603", "episodes:66732"]);
    expect(day.getByRole("link", { name: "Game of Thrones" })).toHaveAttribute("href", "/series/1399");
    expect(within(rows[0]).getByText("S2 E3-E5")).toBeTruthy();
    expect(day.getByRole("link", { name: "The Matrix" })).toHaveAttribute("href", "/movies/603");
    expect(within(rows[1]).getByText("Movie")).toBeTruthy();
    // One cached lookup per distinct show; a failed one keeps its row.
    expect(m.show).toHaveBeenCalledTimes(2);
    expect(day.getByRole("link", { name: "Unknown series" })).toHaveAttribute("href", "/series/66732/season/4/episode/9");
    expect(within(rows[2]).getByText("S4 E9")).toBeTruthy();
    expect(day.getByText("24 more that day")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Breaking Bad" })).toHaveAttribute("href", "/series/1396");
  });

  it("makes no TMDB call for a page without episodes", async () => {
    m.page.mockResolvedValue({ ...full, shows: [] });
    await show();
    expect(m.show).not.toHaveBeenCalled();
  });

  it("paginates by day groups and keeps a year outside the data in the select", async () => {
    m.page.mockResolvedValue({ ...full, totalDays: 21 });
    await show({ year: "2010", page: 2 });
    expect(m.page).toHaveBeenCalledWith(2, 2010);
    expect(screen.getByText("3 pages")).toBeTruthy();
    expect(JSON.parse(screen.getByTestId("year-select").textContent!).years).toEqual([2026, 2025, 2010]);
  });

  it("redirects a page past the end to the last page, keeping the year", async () => {
    m.page.mockResolvedValue({ ...empty, totalDays: 21, oldest: 2025 });
    await expect(show({ year: "2025", page: 9 })).rejects.toThrow("redirect /history?year=2025&page=3");
    await expect(show({ page: 9 })).rejects.toThrow("redirect /history?page=3");
  });

  it("links to /trending when nothing was ever watched, with no year select", async () => {
    m.page.mockResolvedValue(empty);
    await show({ year: "2025" });
    expect(screen.getByRole("link", { name: "Browse trending titles" })).toHaveAttribute("href", "/trending");
    expect(screen.queryByTestId("year-select")).toBeNull();
  });

  it("links to all time when the year has nothing", async () => {
    m.page.mockResolvedValue({ ...empty, oldest: 2025 });
    await show({ year: "2026" });
    expect(screen.getByText("Nothing marked in 2026.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "See all time" })).toHaveAttribute("href", "/history");
    expect(screen.getByTestId("year-select")).toBeTruthy();
  });

  it.each(["abc", "1999", "2027"])("reads ?year=%s as all time", async (year) => {
    await show({ year });
    expect(m.page).toHaveBeenCalledWith(1, "all");
  });
});
