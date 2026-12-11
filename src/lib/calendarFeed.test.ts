import { describe, expect, it } from "vitest";
import { buildCalendar, escapeText, foldLine } from "@/lib/calendarFeed";
import type { EpisodeAiring } from "@/lib/types";
import type { FollowedShow } from "@/lib/upcoming";

const NOW = new Date("2026-12-11T15:04:05Z");
const ep = (seasonNumber: number, episodeNumber: number, airDate: string | null, name = ""): EpisodeAiring => ({
  seasonNumber, episodeNumber, name, airDate, stillPath: null,
});
const show = (id: number, title: string, last: EpisodeAiring | null, next: EpisodeAiring | null = null): FollowedShow => ({
  id, title, posterPath: null, lastEpisode: last, nextEpisode: next,
});
const build = (shows: FollowedShow[], watched: string[] = []) =>
  buildCalendar({
    shows,
    watchedKeys: new Set(watched),
    now: NOW,
    episodeUrl: (e) => `https://example.test/series/${e.showId}/season/${e.seasonNumber}/episode/${e.episodeNumber}`,
  });
/** Unfolded content lines, as a calendar app reads them. */
const unfold = (file: string) => file.replace(/\r\n /g, "").split("\r\n");
const octets = (line: string) => new TextEncoder().encode(line).length;

describe("escapeText", () => {
  it("escapes backslash, semicolon and comma, and writes any line break as \\n", () => {
    expect(escapeText("a\\b; c, d")).toBe("a\\\\b\\; c\\, d");
    expect(escapeText("one\r\ntwo\nthree\rfour five")).toBe("one\\ntwo\\nthree\\nfour\\nfive");
  });

  it("drops other control characters, so a title can never start a new content line", () => {
    expect(escapeText("a\u0000b\tc\u007fd")).toBe("abcd");
    expect(escapeText("x\r\nBEGIN:VEVENT")).toBe("x\\nBEGIN:VEVENT");
  });
});

describe("foldLine", () => {
  it("leaves a line of 75 octets alone and folds the 76th onto a line starting with a space", () => {
    expect(foldLine("a".repeat(75))).toBe("a".repeat(75));
    expect(foldLine("a".repeat(76))).toBe(`${"a".repeat(75)}\r\n a`);
  });

  it("counts octets, not characters, and never splits a character", () => {
    const line = `SUMMARY:${"é".repeat(60)}${"😀".repeat(20)}`;
    const folded = foldLine(line).split("\r\n");
    expect(folded.length).toBeGreaterThan(2);
    for (const part of folded) expect(octets(part)).toBeLessThanOrEqual(75);
    for (const part of folded.slice(1)) expect(part.startsWith(" ")).toBe(true);
    expect(folded.map((part, i) => (i ? part.slice(1) : part)).join("")).toBe(line);
  });
});

describe("buildCalendar", () => {
  it("is a calendar with CRLF line ends, a name and no events when nothing airs", () => {
    const file = build([]);
    expect(file.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(file.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
    const lines = unfold(file);
    expect(lines.slice(0, 3)).toEqual(["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Watch Wave//Upcoming episodes//EN"]);
    expect(lines).toContain("X-WR-CALNAME:Watch Wave episodes");
    expect(lines).not.toContain("BEGIN:VEVENT");
  });

  it("writes one all-day event per airing with a stable UID, a UTC DTSTAMP and the episode link", () => {
    const lines = unfold(build([show(1399, "Game of Thrones", ep(8, 5, "2026-12-09", "The Bells"), ep(8, 6, "2026-12-31"))]));
    expect(lines.filter((l) => l === "BEGIN:VEVENT")).toHaveLength(2);
    const start = lines.indexOf("BEGIN:VEVENT");
    expect(lines.slice(start, start + 9)).toEqual([
      "BEGIN:VEVENT",
      "UID:tv-1399-s8-e5@watch-wave",
      "DTSTAMP:20261211T150405Z",
      "DTSTART;VALUE=DATE:20261209",
      "DTEND;VALUE=DATE:20261210",
      "SUMMARY:Game of Thrones · S8 E5 — The Bells",
      "URL:https://example.test/series/1399/season/8/episode/5",
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    ]);
    // No episode name: no dangling dash. The day after Dec 31 is next year's Jan 1.
    expect(lines).toContain("SUMMARY:Game of Thrones · S8 E6");
    expect(lines).toContain("DTEND;VALUE=DATE:20270101");
  });

  it("covers what /upcoming shows: 7 days back to 90 ahead, watched and undated episodes left out", () => {
    const lines = unfold(
      build(
        [
          show(1, "Edge back", ep(1, 1, "2026-12-04")),
          show(2, "Too old", ep(1, 1, "2026-12-03")),
          show(3, "Edge ahead", null, ep(1, 1, "2027-03-11")),
          show(4, "Too far", null, ep(1, 1, "2027-03-12")),
          show(5, "Watched", ep(2, 3, "2026-12-10")),
          show(6, "Undated", null, ep(1, 1, null)),
          show(7, "Today", null, ep(1, 2, "2026-12-11")),
        ],
        ["5:2:3"],
      ),
    );
    expect(lines.filter((l) => l.startsWith("UID:"))).toEqual([
      "UID:tv-1-s1-e1@watch-wave",
      "UID:tv-7-s1-e2@watch-wave",
      "UID:tv-3-s1-e1@watch-wave",
    ]);
  });

  it("escapes and folds what TMDB supplies, and leaves out an airing whose date is not a real date", () => {
    const title = `Law, Order; and a very long title ${"x".repeat(80)}`;
    const file = build([
      show(9, title, ep(1, 1, "2026-12-10", "Part 1\r\nEND:VCALENDAR")),
      show(10, "Bad date", ep(1, 1, "2026-12-10\r\nX-EVIL:1")),
      show(11, "Impossible date", ep(1, 1, "2026-13-45")),
      // Parses (as March 2) but is not a day: it would otherwise be written as 20270230.
      show(12, "February 30", null, ep(1, 1, "2027-02-30")),
    ]);
    for (const line of file.split("\r\n")) expect(octets(line)).toBeLessThanOrEqual(75);
    const lines = unfold(file);
    expect(lines.filter((l) => l.startsWith("UID:"))).toEqual(["UID:tv-9-s1-e1@watch-wave"]);
    expect(lines).toContain(`SUMMARY:Law\\, Order\\; and a very long title ${"x".repeat(80)} · S1 E1 — Part 1\\nEND:VCALENDAR`);
    expect(lines.filter((l) => l === "END:VCALENDAR")).toHaveLength(1);
    expect(file).not.toContain("X-EVIL");
    expect(file).not.toContain("20270230");
  });
});
