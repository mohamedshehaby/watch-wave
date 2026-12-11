import { describe, expect, it } from "vitest";
import { airDateLabel, groupUpcoming, isNewEpisode, watchedKey, type FollowedShow } from "./upcoming";
import type { EpisodeAiring } from "@/lib/types";

const TODAY = "2026-12-04";
const ep = (airDate: string | null, episodeNumber = 1, seasonNumber = 1): EpisodeAiring => ({
  seasonNumber, episodeNumber, name: `Episode ${episodeNumber}`, airDate, stillPath: null,
});
const show = (id: number, last: EpisodeAiring | null, next: EpisodeAiring | null = null, title = `Show ${id}`): FollowedShow => ({
  id, title, posterPath: `/p${id}.jpg`, lastEpisode: last, nextEpisode: next,
});
const none = new Set<string>();
const ids = (list: { showId: number }[]) => list.map((e) => e.showId);

describe("groupUpcoming", () => {
  it("buckets by air date: last 7 days, today to +6, +7 to +90; nothing outside", () => {
    const dates: [number, string][] = [
      [1, "2026-11-26"], // -8
      [2, "2026-11-27"], // -7
      [3, "2026-12-03"], // yesterday
      [4, "2026-12-04"], // today
      [5, "2026-12-10"], // +6
      [6, "2026-12-11"], // +7
      [7, "2027-03-04"], // +90
      [8, "2027-03-05"], // +91
    ];
    const g = groupUpcoming(dates.map(([id, d]) => show(id, null, ep(d))), none, TODAY);
    expect(ids(g.recent)).toEqual([3, 2]);
    expect(ids(g.thisWeek)).toEqual([4, 5]);
    expect(ids(g.later)).toEqual([6, 7]);
  });

  it("counts a stale cached next episode dated before today as recently aired", () => {
    const g = groupUpcoming([show(1, ep("2026-11-28", 4), ep("2026-12-02", 5))], none, TODAY);
    expect(g.recent.map((e) => e.episodeNumber)).toEqual([5, 4]);
    expect(g.thisWeek).toEqual([]);
  });

  it("skips undated airings and shows with nothing to place", () => {
    const g = groupUpcoming([show(1, ep(null)), show(2, null, ep(null)), show(3, null, null)], none, TODAY);
    expect([...g.recent, ...g.thisWeek, ...g.later]).toEqual([]);
  });

  it("hides watched episodes, by show, season and episode", () => {
    const g = groupUpcoming(
      [show(1, ep("2026-12-01", 2, 3)), show(2, ep("2026-12-01", 2, 3))],
      new Set([watchedKey(1, 3, 2)]),
      TODAY,
    );
    expect(ids(g.recent)).toEqual([2]);
  });

  it("lists the same episode once when last and next both name it", () => {
    const g = groupUpcoming([show(1, ep("2026-12-03"), ep("2026-12-03"))], none, TODAY);
    expect(g.recent).toHaveLength(1);
  });

  it("orders recent newest first and the rest soonest first, ties by show title", () => {
    const g = groupUpcoming(
      [
        show(1, ep("2026-12-01"), ep("2026-12-20", 2), "Zeta"),
        show(2, ep("2026-12-03"), ep("2026-12-06", 2), "Beta"),
        show(3, ep("2026-12-01"), ep("2026-12-06", 2), "Alpha"),
      ],
      none,
      TODAY,
    );
    expect(ids(g.recent)).toEqual([2, 3, 1]);
    expect(ids(g.thisWeek)).toEqual([3, 2]);
    expect(ids(g.later)).toEqual([1]);
  });

  it("carries the show and episode fields a row needs", () => {
    const { thisWeek } = groupUpcoming([show(7, null, ep("2026-12-05", 3, 2))], none, TODAY);
    expect(thisWeek).toEqual([
      {
        showId: 7, showTitle: "Show 7", posterPath: "/p7.jpg",
        seasonNumber: 2, episodeNumber: 3, name: "Episode 3", airDate: "2026-12-05", stillPath: null,
      },
    ]);
  });
});

describe("isNewEpisode", () => {
  const watched = new Date("2026-12-01T20:00:00Z");

  it("is new only when it aired after the day of the last watch and before today (UTC)", () => {
    expect(isNewEpisode("2026-11-30", watched, TODAY)).toBe(false);
    expect(isNewEpisode("2026-12-01", watched, TODAY)).toBe(false);
    expect(isNewEpisode("2026-12-02", watched, TODAY)).toBe(true);
    expect(isNewEpisode("2026-12-03", watched, TODAY)).toBe(true);
    // Dated today: TMDB gives no air time, so it may not be out yet in a viewer's evening west of UTC.
    expect(isNewEpisode(TODAY, watched, TODAY)).toBe(false);
  });

  it("is never new when undated, not aired yet, or older than 14 days", () => {
    const longAgo = new Date("2026-10-01T00:00:00Z");
    expect(isNewEpisode(null, watched, TODAY)).toBe(false);
    expect(isNewEpisode("2026-12-05", watched, TODAY)).toBe(false);
    expect(isNewEpisode("2026-11-20", longAgo, TODAY)).toBe(true); // -14
    expect(isNewEpisode("2026-11-19", longAgo, TODAY)).toBe(false); // -15
  });
});

describe("airDateLabel", () => {
  it("is always the absolute UTC date, never Today or Tomorrow", () => {
    expect(airDateLabel("2026-12-04", "en")).toBe("Fri, Dec 4");
    expect(airDateLabel("2026-12-05", "en")).toBe("Sat, Dec 5");
    expect(airDateLabel("2026-12-02", "en")).toBe("Wed, Dec 2");
    expect(airDateLabel("2027-01-14", "en")).toBe("Thu, Jan 14");
  });
  it("is the same absolute date in Arabic, with Latin digits", () => {
    expect(airDateLabel("2026-12-04", "ar")).toBe("الجمعة، 4 ديسمبر");
  });
});
