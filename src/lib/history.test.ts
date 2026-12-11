import { describe, expect, it } from "vitest";
import {
  buildHistoryDays,
  entryHref,
  episodesLabel,
  historyDayLabel,
  moreLabel,
  parseHistoryYear,
  type HistoryShowRow,
  type HistoryTitleRow,
} from "@/lib/history";

const show = (over: Partial<HistoryShowRow> = {}): HistoryShowRow => ({
  day: "2026-12-10", showId: 1399, episodes: 1, seasons: 1, season: 2, first: 3, last: 3,
  at: new Date("2026-12-10T20:00:00Z"), ...over,
});
const title = (over: Partial<HistoryTitleRow> = {}): HistoryTitleRow => ({
  day: "2026-12-10", mediaType: "movie", tmdbId: 603, title: "The Matrix", posterPath: "/m.jpg",
  at: new Date("2026-12-10T21:00:00Z"), ...over,
});

describe("parseHistoryYear", () => {
  it.each([
    [undefined, "all"],
    ["all", "all"],
    ["2025", 2025],
    ["2026", 2026],
    ["1999", "all"],
    ["2027", "all"],
    ["abc", "all"],
    [["2025", "2024"], "all"],
  ])("%j -> %j", (raw, expected) => {
    expect(parseHistoryYear(raw, 2026)).toBe(expected);
  });
});

describe("historyDayLabel", () => {
  it("is an absolute UTC date with the year", () => {
    expect(historyDayLabel("2024-12-06", "en")).toBe("Fri, Dec 6, 2024");
    expect(historyDayLabel("2026-01-01", "en")).toBe("Thu, Jan 1, 2026");
  });
  it("is the same date in Arabic, with Latin digits", () => {
    expect(historyDayLabel("2024-12-06", "ar")).toBe("الجمعة، 6 ديسمبر 2024");
  });
});

describe("episodesLabel", () => {
  it("names a single episode", () => {
    expect(episodesLabel(show())).toBe("S2 E3");
  });
  it("names one unbroken run in one season", () => {
    expect(episodesLabel(show({ episodes: 3, last: 5 }))).toBe("S2 E3-E5");
  });
  it("counts a run with a gap", () => {
    expect(episodesLabel(show({ episodes: 3, last: 6 }))).toBe("3 episodes");
  });
  it("counts episodes across seasons", () => {
    expect(episodesLabel(show({ episodes: 6, seasons: 2, season: 1, first: 1, last: 6 }))).toBe("6 episodes");
  });
});

describe("entryHref", () => {
  it("links a movie and a series to their pages", () => {
    expect(entryHref({ kind: "title", ...title() })).toBe("/movies/603");
    expect(entryHref({ kind: "title", ...title({ mediaType: "tv", tmdbId: 1399 }) })).toBe("/series/1399");
  });
  it("links a single episode to the episode and several to the show", () => {
    expect(entryHref({ kind: "episodes", ...show() })).toBe("/series/1399/season/2/episode/3");
    expect(entryHref({ kind: "episodes", ...show({ episodes: 3, last: 5 }) })).toBe("/series/1399");
  });
});

describe("moreLabel", () => {
  it("has one helper for the plural", () => {
    expect(moreLabel(1)).toBe("1 more that day");
    expect(moreLabel(2980)).toBe("2980 more that day");
  });
});

describe("buildHistoryDays", () => {
  it("groups by day, newest day and newest row first, mixing titles and episodes", () => {
    const days = buildHistoryDays(
      [
        { day: "2026-12-09", titles: 1, shows: 0 },
        { day: "2026-12-10", titles: 1, shows: 1 },
      ],
      [title(), title({ day: "2026-12-09", tmdbId: 13, at: new Date("2026-12-09T08:00:00Z") })],
      [show({ at: new Date("2026-12-10T22:00:00Z") })],
    );
    expect(days.map((d) => d.day)).toEqual(["2026-12-10", "2026-12-09"]);
    expect(days[0].entries.map((e) => e.kind)).toEqual(["episodes", "title"]);
    expect(days[1].entries).toHaveLength(1);
    expect(days.map((d) => d.more)).toEqual([0, 0]);
  });

  it("counts what a capped day left out", () => {
    const [day] = buildHistoryDays([{ day: "2026-12-10", titles: 3000, shows: 2 }], [title()], [show()]);
    expect(day.more).toBe(3000);
  });

  it("keeps a day whose rows are missing rather than dropping it", () => {
    expect(buildHistoryDays([{ day: "2026-12-10", titles: 1, shows: 0 }], [], [])).toEqual([
      { day: "2026-12-10", entries: [], more: 1 },
    ]);
  });
});
