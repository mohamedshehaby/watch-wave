import { intlLocale } from "@/i18n/format";
import type { Locale } from "@/i18n/routing";
import { paths } from "@/app/paths";
import { parseStatsYear, type StatsYear } from "@/lib/stats";

/** Day groups per page of /history. */
export const HISTORY_DAYS = 10;
/** Rows of each kind (titles, shows) read for one day; the rest of that day is only counted. */
export const HISTORY_DAY_ROWS = 20;
/** Distinct shows whose name and poster one page looks up on TMDB; a show past it is listed as "Series". */
export const HISTORY_MAX_SHOWS = 60;
/** `?page=` is clamped to this before it becomes an OFFSET. */
export const HISTORY_MAX_PAGE = 10_000;

/** One day that has history, with how many rows of each kind it holds in full. */
export type HistoryDayCount = { day: string; titles: number; shows: number };
/** A movie or series marked Watched. */
export type HistoryTitleRow = {
  day: string; mediaType: string; tmdbId: number; title: string; posterPath: string | null; at: Date;
};
/** One show's episodes watched on one day, already collapsed by the database. */
export type HistoryShowRow = {
  day: string; showId: number; episodes: number; seasons: number; season: number; first: number; last: number; at: Date;
};
export type HistoryEntry = ({ kind: "title" } & HistoryTitleRow) | ({ kind: "episodes" } & HistoryShowRow);
export type HistoryDay = { day: string; entries: HistoryEntry[]; more: number };

/** `?year=`: a year /stats accepts; anything else, "all" and a missing param included, is all time. */
export function parseHistoryYear(raw: unknown, currentYear: number): StatsYear {
  const year = parseStatsYear(raw, currentYear);
  return String(year) === raw ? year : "all";
}

/** "Fri, Dec 6, 2024", always absolute and in UTC (see airDateLabel); with the year, since history spans years. */
export function historyDayLabel(day: string, locale: Locale): string {
  return new Date(day).toLocaleDateString(intlLocale(locale), {
    weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  });
}

/** One unbroken run in one season; the unique key on EpisodeWatch means a run of n numbers has n rows. */
const isRun = (row: HistoryShowRow) => row.seasons === 1 && row.last - row.first + 1 === row.episodes;

/** What an episode row says: one episode, one unbroken run in one season, or just how many. */
export type EpisodesLabel =
  | { kind: "episode"; season: number; episode: number }
  | { kind: "run"; season: number; first: number; last: number }
  | { kind: "count"; episodes: number };

/** "S2 E3", "S2 E3-E5" for one unbroken run in one season, otherwise "6 episodes": as a value, not a sentence. */
export function episodesLabel(row: HistoryShowRow): EpisodesLabel {
  if (!isRun(row)) return { kind: "count", episodes: row.episodes };
  return row.episodes === 1
    ? { kind: "episode", season: row.season, episode: row.first }
    : { kind: "run", season: row.season, first: row.first, last: row.last };
}

/** A single episode links to its page; anything else to the title. */
export function entryHref(entry: HistoryEntry): string {
  if (entry.kind === "title") {
    return entry.mediaType === "movie" ? paths.movieDetails(entry.tmdbId) : paths.seriesDetails(entry.tmdbId);
  }
  return entry.episodes === 1
    ? paths.episode(entry.showId, entry.season, entry.first)
    : paths.seriesDetails(entry.showId);
}

/** Puts the page's rows under their days (newest day first, newest row first) and counts what a day left out. */
export function buildHistoryDays(
  counts: HistoryDayCount[],
  titles: HistoryTitleRow[],
  shows: HistoryShowRow[],
): HistoryDay[] {
  const entries: HistoryEntry[] = [
    ...titles.map((row) => ({ kind: "title" as const, ...row })),
    ...shows.map((row) => ({ kind: "episodes" as const, ...row })),
  ];
  return [...counts]
    .sort((a, b) => (a.day < b.day ? 1 : -1))
    .map(({ day, titles: titleCount, shows: showCount }) => {
      const own = entries.filter((e) => e.day === day).sort((a, b) => b.at.getTime() - a.at.getTime());
      return { day, entries: own, more: Math.max(0, titleCount + showCount - own.length) };
    });
}
