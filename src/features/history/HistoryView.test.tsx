import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const m = vi.hoisted(() => ({ user: vi.fn(), page: vi.fn(), show: vi.fn() }));
vi.mock("@/lib/queries/apiAuth", () => ({ getCurrentUser: m.user }));
vi.mock("@/lib/actions/history", () => ({ getHistoryPage: m.page }));
vi.mock("@/lib/tmdb/series", () => ({ getTvShowDetails: m.show }));
// The streamed half is an async Server Component with its own test; here it only reports its props.
vi.mock("@/features/history/HistoryDays", async (actual) => ({
  ...(await actual<typeof import("@/features/history/HistoryDays")>()),
  default: (p: { days: { day: string }[]; showIds: number[] }) => (
    <div data-testid="named-days">{JSON.stringify({ days: p.days.map((d) => d.day), showIds: p.showIds })}</div>
  ),
}));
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

  it("defaults to all time and hands the page's days and distinct shows to the streamed list", async () => {
    await show();
    expect(m.page).toHaveBeenCalledWith(1, "all");
    expect(screen.getByRole("heading", { level: 1, name: "Your history" })).toBeTruthy();
    expect(screen.getByText("Based on when you marked titles as watched.")).toBeTruthy();
    expect(JSON.parse(screen.getByTestId("named-days").textContent!)).toEqual({
      days: ["2026-12-10", "2025-11-02"],
      showIds: [1399, 66732],
    });
    expect(JSON.parse(screen.getByTestId("year-select").textContent!)).toEqual({
      value: "all", years: [2026, 2025], route: "history",
    });
    expect(screen.queryByText(/pages$/)).toBeNull();
    // The view itself never waits for TMDB.
    expect(m.show).not.toHaveBeenCalled();
  });

  it("looks up at most 60 distinct shows, the newest rows first", async () => {
    const many = Array.from({ length: 70 }, (_, i) => ({
      ...full.shows[0], showId: 1000 + i, at: at(`2026-12-10T12:00:${String(i % 60).padStart(2, "0")}Z`),
    }));
    m.page.mockResolvedValue({ ...full, shows: [...many, { ...many[0], day: "2025-11-02" }] });
    await show();
    const { showIds } = JSON.parse(screen.getByTestId("named-days").textContent!);
    expect(showIds).toHaveLength(60);
    expect(new Set(showIds).size).toBe(60);
    expect(showIds[0]).toBe(1059);
  });

  it("renders a page without episodes at once, with no streamed half and no TMDB call", async () => {
    m.page.mockResolvedValue({ ...full, shows: [] });
    const { container } = await show();
    expect(screen.queryByTestId("named-days")).toBeNull();
    expect(Array.from(container.querySelectorAll("[data-history-day]")).map((s) => s.getAttribute("data-history-day"))).toEqual([
      "2026-12-10",
      "2025-11-02",
    ]);
    expect(screen.getByRole("link", { name: "The Matrix" })).toHaveAttribute("href", "/movies/603");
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
