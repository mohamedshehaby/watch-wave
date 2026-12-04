import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { HoursNote, HoursTile } from "@/features/stats/HoursSection";
import { planFetches, type StatsRows } from "@/lib/stats";
import type { StatsDetails } from "@/lib/tmdb/statsDetails";

const at = new Date("2026-03-01T00:00:00Z");
const movies = (...ids: number[]) => ids.map((tmdbId) => ({ mediaType: "movie", tmdbId, updatedAt: at }));
const episodes = (showId: number, n: number) =>
  Array.from({ length: n }, (_, i) => ({ showId, seasonNumber: 1, episodeNumber: i + 1, watchedAt: at }));
const rows = (over: Partial<StatsRows>): StatsRows => ({
  watched: [], episodes: [], ratings: [], topRated: [], favorites: 0, ...over,
});
const details = (over: Partial<Record<keyof StatsDetails, Map<unknown, unknown>>>) =>
  Promise.resolve({ movies: new Map(), shows: new Map(), seasons: new Map(), ...over } as unknown as StatsDetails);
const props = (r: StatsRows, d: Promise<StatsDetails>) => ({ rows: r, plan: planFetches(r), details: d });
const tile = (container: HTMLElement) => container.querySelector('[data-stat="hours"]');

afterEach(() => vi.restoreAllMocks());

describe("HoursTile", () => {
  it("shows exact hours, rounded down, with no estimate mark", async () => {
    const r = rows({ watched: movies(1, 2) });
    const d = details({ movies: new Map([[1, { runtime: 120 }], [2, { runtime: 59 }]]) });
    const { container } = render((await HoursTile(props(r, d)))!);
    expect(tile(container)?.getAttribute("data-value")).toBe("2");
    expect(tile(container)?.textContent).toContain("2 h");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("marks estimated hours with a tilde that names the estimate", async () => {
    const r = rows({ episodes: episodes(7, 4) });
    const d = details({ shows: new Map([[7, { episodeRunTime: 45 }]]) });
    const { container } = render((await HoursTile(props(r, d)))!);
    const mark = screen.getByRole("button", { name: "Estimated: 4 of 4 episodes use an average runtime." });
    expect(mark.textContent).toBe("~");
    expect(tile(container)?.getAttribute("data-estimated")).toBe("true");
    expect(tile(container)?.textContent).toContain("3 h");
  });

  it("adds days above 48 hours", async () => {
    const r = rows({ watched: movies(1, 2) });
    const d = details({ movies: new Map([[1, { runtime: 1500 }], [2, { runtime: 1440 }]]) });
    const { container } = render((await HoursTile(props(r, d)))!);
    expect(tile(container)?.textContent).toContain("49 h");
    expect(tile(container)?.textContent).toContain("2 days");
  });

  it("renders nothing and warns when the TMDB lookups fail", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = rows({ watched: movies(1) });
    expect(await HoursTile(props(r, Promise.reject(new Error("down"))))).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("renders nothing, not 0 h, when every lookup failed", async () => {
    const r = rows({ watched: movies(1, 2), episodes: episodes(7, 2) });
    expect(await HoursTile(props(r, details({})))).toBeNull();
  });

  it("marks hours that leave out failed lookups with a tilde that says so", async () => {
    const r = rows({ watched: movies(1, 2) });
    const d = details({ movies: new Map([[1, { runtime: 120 }]]) });
    const { container } = render((await HoursTile(props(r, d)))!);
    expect(screen.getByRole("button", { name: "1 movie could not be loaded and is not counted." }).textContent).toBe("~");
    expect(tile(container)?.textContent).toContain("2 h");
  });
});

describe("HoursNote", () => {
  it("says how many titles had no runtime", async () => {
    const r = rows({ watched: movies(1, 2) });
    const d = details({ movies: new Map([[1, { runtime: 90 }], [2, { runtime: null }]]) });
    render((await HoursNote(props(r, d)))!);
    expect(screen.getByText("1 movie had no runtime and is not counted.")).toBeTruthy();
  });

  it("repeats the tilde's explanation as text, for touch screens", async () => {
    const r = rows({ watched: movies(1, 2), episodes: episodes(7, 4) });
    const d = details({ movies: new Map([[1, { runtime: 90 }]]), shows: new Map([[7, { episodeRunTime: 45 }]]) });
    render((await HoursNote(props(r, d)))!);
    expect(
      screen.getByText(
        "Estimated: 4 of 4 episodes use an average runtime. 1 movie could not be loaded and is not counted.",
      ),
    ).toBeTruthy();
  });

  it("renders nothing when every lookup failed", async () => {
    const r = rows({ watched: movies(1, 2) });
    expect(await HoursNote(props(r, details({})))).toBeNull();
  });

  it("renders nothing when every title had a runtime", async () => {
    const r = rows({ watched: movies(1) });
    expect(await HoursNote(props(r, details({ movies: new Map([[1, { runtime: 90 }]]) })))).toBeNull();
  });
});
