import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";

const m = vi.hoisted(() => ({ show: vi.fn() }));
vi.mock("@/lib/tmdb/series", () => ({ getTvShowDetails: m.show }));

import NamedHistoryDays, { HistoryDays } from "@/features/history/HistoryDays";
import { buildHistoryDays } from "@/lib/history";

const at = (iso: string) => new Date(iso);
const days = buildHistoryDays(
  [
    { day: "2026-12-10", titles: 25, shows: 3 },
    { day: "2025-11-02", titles: 1, shows: 1 },
  ],
  [
    { day: "2026-12-10", mediaType: "movie", tmdbId: 603, title: "The Matrix", posterPath: "/m.jpg", at: at("2026-12-10T10:00:00Z") },
    { day: "2025-11-02", mediaType: "tv", tmdbId: 1396, title: "Breaking Bad", posterPath: null, at: at("2025-11-02T10:00:00Z") },
  ],
  [
    { day: "2026-12-10", showId: 1399, episodes: 3, seasons: 1, season: 2, first: 3, last: 5, at: at("2026-12-10T12:00:00Z") },
    { day: "2026-12-10", showId: 66732, episodes: 1, seasons: 1, season: 4, first: 9, last: 9, at: at("2026-12-10T09:00:00Z") },
    { day: "2026-12-10", showId: 7, episodes: 6, seasons: 2, season: 1, first: 1, last: 4, at: at("2026-12-10T08:00:00Z") },
    { day: "2025-11-02", showId: 1399, episodes: 1, seasons: 1, season: 1, first: 1, last: 1, at: at("2025-11-02T09:00:00Z") },
  ],
);
const day = (container: HTMLElement, iso: string) =>
  within(container.querySelector(`[data-history-day="${iso}"]`) as HTMLElement);

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  m.show.mockImplementation(async (id: number) => {
    if (id === 66732) throw new Error("tmdb down");
    return { title: "Game of Thrones", posterPath: "/got.jpg" };
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("NamedHistoryDays", () => {
  const show = async () => render(await NamedHistoryDays({ days, showIds: [1399, 66732] }));

  it("groups rows under absolute UTC day headings that name their sections, newest first", async () => {
    await show();
    expect(screen.getAllByRole("region").map((r) => r.getAttribute("data-history-day"))).toEqual(["2026-12-10", "2025-11-02"]);
    expect(screen.getByRole("region", { name: "Thu, Dec 10, 2026" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Sun, Nov 2, 2025" })).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(2);
  });

  it("names each episode row by show and episodes, so two rows of one show differ", async () => {
    const { container } = await show();
    const newest = day(container, "2026-12-10");
    expect(newest.getAllByRole("listitem").map((r) => r.getAttribute("data-history-entry"))).toEqual([
      "episodes:1399", "movie:603", "episodes:66732", "episodes:7",
    ]);
    expect(newest.getByRole("link", { name: "Game of Thrones S2 E3-E5" })).toHaveAttribute("href", "/series/1399");
    expect(day(container, "2025-11-02").getByRole("link", { name: "Game of Thrones S1 E1" })).toHaveAttribute(
      "href", "/series/1399/season/1/episode/1",
    );
    expect(newest.getByRole("link", { name: "The Matrix" })).toHaveAttribute("href", "/movies/603");
    expect(screen.getByRole("link", { name: "Breaking Bad" })).toHaveAttribute("href", "/series/1396");
    expect(newest.getByText("24 more that day")).toBeTruthy();
  });

  it("keeps the row of a failed lookup and of a show past the cap, one lookup per given show", async () => {
    const { container } = await show();
    expect(m.show).toHaveBeenCalledTimes(2);
    const newest = day(container, "2026-12-10");
    expect(newest.getByRole("link", { name: "Unknown series S4 E9" })).toHaveAttribute("href", "/series/66732/season/4/episode/9");
    expect(newest.getByRole("link", { name: "Series 6 episodes" })).toHaveAttribute("href", "/series/7");
  });
});

describe("HistoryDays while the names load", () => {
  it("renders the same rows, each episode row already a link named by its episodes", () => {
    const { container } = render(<HistoryDays days={days} shows={null} />);
    const newest = day(container, "2026-12-10");
    expect(newest.getAllByRole("listitem")).toHaveLength(4);
    expect(newest.getByRole("link", { name: "S2 E3-E5" })).toHaveAttribute("href", "/series/1399");
    expect(newest.getByRole("link", { name: "The Matrix" })).toBeTruthy();
    expect(screen.queryByText("Unknown series")).toBeNull();
    expect(m.show).not.toHaveBeenCalled();
  });
});

describe("the line under a capped day", () => {
  const capped = (more: number) =>
    buildHistoryDays(
      [{ day: "2026-12-10", titles: more + 1, shows: 0 }],
      [{ day: "2026-12-10", mediaType: "movie", tmdbId: 603, title: "The Matrix", posterPath: null, at: at("2026-12-10T10:00:00Z") }],
      [],
    );

  it("counts what the day left out, ungrouped as before", () => {
    render(<HistoryDays days={capped(1)} shows={new Map()} />);
    expect(screen.getByText("1 more that day")).toBeTruthy();
    cleanup();
    render(<HistoryDays days={capped(2980)} shows={new Map()} />);
    expect(screen.getByText("2980 more that day")).toBeTruthy();
  });
});
