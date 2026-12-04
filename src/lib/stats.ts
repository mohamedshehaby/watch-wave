import { paths } from "@/app/paths";

// Pure rules behind /stats. Every count is per user; a year is a UTC calendar year, applied to the
// timestamp each table has (WatchStatus.updatedAt of a WATCHED row, EpisodeWatch.watchedAt,
// Rating.updatedAt, Favorite.createdAt), so "watched in 2026" means "marked as watched in 2026".

export const STATS_YEAR_FLOOR = 2000;
// TMDB caps: at most 200 + 60 + 60 cached calls per page view, 8 at a time (mapSettled).
export const MAX_MOVIES = 200;
export const MAX_SHOWS = 60;
export const MAX_SEASONS_PER_SHOW = 3;
export const MAX_SEASON_FETCHES = 60;
export const TOP_GENRES = 8;
export const TOP_SERIES = 5;
export const TOP_RATED = 6;
export const TOP_RATED_MIN = 9;
// Below these a chart shows its numbers as plain text instead.
export const GENRE_CHART_MIN = 2; // titles with a genre
export const RATING_CHART_MIN = 3; // ratings
export const MONTH_CHART_MIN = 2; // months with activity

export type StatsYear = number | "all";
export type WatchedRow = { mediaType: string; tmdbId: number; updatedAt: Date };
export type EpisodeRow = { showId: number; seasonNumber: number; episodeNumber: number; watchedAt: Date };
export type RatingRow = {
  mediaType: string;
  tmdbId: number;
  title: string;
  posterPath: string | null;
  value: number;
  updatedAt: Date;
};
/** One period's rows: WATCHED statuses and ratings newest first, plus the favorites count. */
export type StatsRows = { watched: WatchedRow[]; episodes: EpisodeRow[]; ratings: RatingRow[]; favorites: number };

export type FetchPlan = { movies: number[]; shows: number[]; seasons: { showId: number; seasonNumber: number }[] };
/** Successful TMDB lookups only; a failed one is simply absent. */
export type Fetched = {
  movies: Map<number, { runtime: number | null; genres: string[] }>;
  shows: Map<number, { episodeRunTime: number | null; genres: string[] }>;
  seasons: Map<string, { episodeNumber: number; runtime: number | null }[]>;
};
export type Hours = {
  minutes: number;
  movies: number;
  episodes: number;
  estimatedMovies: number;
  estimatedEpisodes: number;
  missingMovies: number;
  missingEpisodes: number;
};

export const formatCount = (n: number) => new Intl.NumberFormat("en-US").format(n);
export const plural = (n: number, word: string) => `${formatCount(n)} ${word}${n === 1 ? "" : "s"}`;
/** "a", "a and b", "a, b and c". */
export const joinAnd = (items: string[]) =>
  items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
export const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;
const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);
const isMovie = (row: WatchedRow) => row.mediaType === "movie";
export const seasonKey = (showId: number, seasonNumber: number) => `${showId}:${seasonNumber}`;

/** `?year=`: "all" or a four-digit year from 2000 to the current one; anything else is the current year. */
export function parseStatsYear(raw: unknown, currentYear: number): StatsYear {
  if (raw === "all") return "all";
  const year = typeof raw === "string" && /^\d{4}$/.test(raw) ? Number(raw) : NaN;
  return year >= STATS_YEAR_FLOOR && year <= currentYear ? year : currentYear;
}

/** The year select's href: the current year is the route's default, so it has no `?year=`. */
export function nextStatsHref(key: string, currentYear: number): string {
  if (key === "all") return paths.stats("all");
  const year = Number(key);
  return year === currentYear || !Number.isInteger(year) ? paths.stats() : paths.stats(year);
}

/** UTC bounds for a Prisma `where`; undefined (no filter) for all time. */
export function periodRange(year: StatsYear): { gte: Date; lt: Date } | undefined {
  if (year === "all") return undefined;
  return { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) };
}

/** The current year down to the oldest year with data, never below 2000. */
export function yearOptions(oldestYear: number | null, currentYear: number): number[] {
  const from = Math.min(Math.max(oldestYear ?? currentYear, STATS_YEAR_FLOOR), currentYear);
  return Array.from({ length: currentYear - from + 1 }, (_, i) => currentYear - i);
}

export function countStats(rows: StatsRows) {
  const movies = rows.watched.filter(isMovie).length;
  return {
    movies,
    episodes: rows.episodes.length,
    seriesStarted: new Set(rows.episodes.map((e) => e.showId)).size,
    seriesFinished: rows.watched.length - movies,
    ratings: rows.ratings.length,
    favorites: rows.favorites,
  };
}

export function ratingHistogram(values: number[]): { bins: number[]; total: number; mean: number | null } {
  const bins = Array<number>(10).fill(0);
  for (const v of values) if (v >= 1 && v <= 10) bins[v - 1]++;
  const total = bins.reduce((a, b) => a + b, 0);
  const sum = bins.reduce((a, n, i) => a + n * (i + 1), 0);
  return { bins, total, mean: total ? Math.round((sum / total) * 10) / 10 : null };
}

/** Episodes and movies per UTC month of the period's rows (meant for a single year). */
export function monthBuckets(rows: StatsRows): { episodes: number; movies: number }[] {
  const months = Array.from({ length: 12 }, () => ({ episodes: 0, movies: 0 }));
  for (const e of rows.episodes) months[e.watchedAt.getUTCMonth()].episodes++;
  for (const w of rows.watched) if (isMovie(w)) months[w.updatedAt.getUTCMonth()].movies++;
  return months;
}

export function topRated(ratings: RatingRow[]): RatingRow[] {
  return ratings
    .filter((r) => r.value >= TOP_RATED_MIN)
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
    .slice(0, TOP_RATED);
}

/** Each title counts once per genre; ranked by title count, ties by name; past TOP_GENRES folded into "Other". */
export function rankGenres(titles: string[][]): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const genres of titles) for (const g of Array.from(new Set(genres))) counts.set(g, (counts.get(g) ?? 0) + 1);
  const ranked = Array.from(counts)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "en"));
  if (ranked.length <= TOP_GENRES) return ranked;
  const other = ranked.slice(TOP_GENRES).reduce((n, g) => n + g.count, 0);
  return [...ranked.slice(0, TOP_GENRES), { name: "Other", count: other }];
}

/** One genre list per fetched title of the plan (a show both started and finished is one title). */
export function genreTitles(plan: FetchPlan, fetched: Fetched): string[][] {
  const pick = <T extends { genres: string[] }>(ids: number[], found: Map<number, T>) =>
    ids.flatMap((id) => {
      const hit = found.get(id);
      return hit ? [hit.genres] : [];
    });
  return [...pick(plan.movies, fetched.movies), ...pick(plan.shows, fetched.shows)];
}

/**
 * What to ask TMDB for: the newest MAX_MOVIES movies; the MAX_SHOWS shows (started or finished) with the
 * newest activity; for those shows, in the same order, the MAX_SEASONS_PER_SHOW seasons with the most
 * watched episodes, MAX_SEASON_FETCHES in all.
 */
export function planFetches(rows: StatsRows): FetchPlan {
  const movies = rows.watched.filter(isMovie).slice(0, MAX_MOVIES).map((m) => m.tmdbId);

  const activity = new Map<number, number>();
  const perSeason = new Map<number, Map<number, number>>();
  const touch = (showId: number, at: Date) => activity.set(showId, Math.max(activity.get(showId) ?? 0, at.getTime()));
  for (const e of rows.episodes) {
    touch(e.showId, e.watchedAt);
    const seasons = perSeason.get(e.showId) ?? new Map<number, number>();
    seasons.set(e.seasonNumber, (seasons.get(e.seasonNumber) ?? 0) + 1);
    perSeason.set(e.showId, seasons);
  }
  for (const w of rows.watched) if (!isMovie(w)) touch(w.tmdbId, w.updatedAt);
  const shows = Array.from(activity)
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, MAX_SHOWS)
    .map(([id]) => id);

  const seasons = shows.flatMap((showId) =>
    Array.from(perSeason.get(showId) ?? [])
      .sort((a, b) => b[1] - a[1] || a[0] - b[0])
      .slice(0, MAX_SEASONS_PER_SHOW)
      .map(([seasonNumber]) => ({ showId, seasonNumber })),
  );
  return { movies, shows, seasons: seasons.slice(0, MAX_SEASON_FETCHES) };
}

/**
 * Minutes watched. Movies: TMDB runtime; past the cap, the mean of the fetched runtimes. Episodes: the
 * episode's own runtime; else the mean of known runtimes in the show's fetched seasons; else the show's
 * episodeRunTime; a show past the cap uses the mean runtime of the fetched shows. Anything else is missing.
 * Finished series add nothing: episodes are the only source of series hours.
 */
export function computeHours(rows: StatsRows, plan: FetchPlan, fetched: Fetched): Hours {
  const out: Hours = {
    minutes: 0, movies: rows.watched.filter(isMovie).length, episodes: rows.episodes.length,
    estimatedMovies: 0, estimatedEpisodes: 0, missingMovies: 0, missingEpisodes: 0,
  };

  const known: number[] = [];
  for (const id of plan.movies) {
    const runtime = fetched.movies.get(id)?.runtime;
    if (runtime && runtime > 0) known.push(runtime);
    else out.missingMovies++;
  }
  out.minutes = known.reduce((a, b) => a + b, 0);
  const rest = out.movies - plan.movies.length;
  const movieMean = mean(known);
  if (rest > 0 && movieMean) {
    out.minutes += rest * movieMean;
    out.estimatedMovies = rest;
  } else if (rest > 0) out.missingMovies += rest;

  const seasonRuntimes = new Map<number, number[]>();
  for (const { showId, seasonNumber } of plan.seasons) {
    const runtimes = (fetched.seasons.get(seasonKey(showId, seasonNumber)) ?? []).flatMap((e) =>
      e.runtime && e.runtime > 0 ? [e.runtime] : [],
    );
    seasonRuntimes.set(showId, [...(seasonRuntimes.get(showId) ?? []), ...runtimes]);
  }
  const showRuntime = new Map(
    plan.shows.map((id) => [id, mean(seasonRuntimes.get(id) ?? []) ?? fetched.shows.get(id)?.episodeRunTime ?? null]),
  );
  const fetchedShowsMean = mean(Array.from(showRuntime.values()).filter((m): m is number => m !== null));

  for (const e of rows.episodes) {
    const own = fetched.seasons.get(seasonKey(e.showId, e.seasonNumber))?.find((x) => x.episodeNumber === e.episodeNumber)?.runtime;
    if (own && own > 0) {
      out.minutes += own;
      continue;
    }
    const estimate = showRuntime.has(e.showId) ? showRuntime.get(e.showId) : fetchedShowsMean;
    if (estimate) {
      out.minutes += estimate;
      out.estimatedEpisodes++;
    } else out.missingEpisodes++;
  }
  return out;
}

/** The "~" tooltip text, or null when every counted minute is exact. */
export function estimateNote(h: Hours): string | null {
  const parts = [
    h.estimatedEpisodes && `${formatCount(h.estimatedEpisodes)} of ${plural(h.episodes, "episode")}`,
    h.estimatedMovies && `${formatCount(h.estimatedMovies)} of ${plural(h.movies, "movie")}`,
  ].filter(Boolean);
  if (!parts.length) return null;
  const one = h.estimatedEpisodes + h.estimatedMovies === 1;
  return `Estimated: ${parts.join(" and ")} ${one ? "uses" : "use"} an average runtime.`;
}

export function missingNote(h: Hours): string | null {
  const parts = [
    h.missingMovies && plural(h.missingMovies, "movie"),
    h.missingEpisodes && plural(h.missingEpisodes, "episode"),
  ].filter(Boolean);
  if (!parts.length) return null;
  const one = h.missingMovies + h.missingEpisodes === 1;
  return `${parts.join(" and ")} had no runtime and ${one ? "is" : "are"} not counted.`;
}

/** Whole hours, rounded down; days only above 48 hours. */
export function splitHours(minutes: number): { hours: number; days: number | null } {
  const hours = Math.floor(minutes / 60);
  return { hours, days: hours > 48 ? Math.floor(hours / 24) : null };
}

/** Shows by episodes watched (ties by title), only those with details, at most TOP_SERIES. */
export function topSeries<S extends { title: string }>(
  episodes: EpisodeRow[],
  shows: Map<number, S>,
): { show: S; episodes: number }[] {
  const counts = new Map<number, number>();
  for (const e of episodes) counts.set(e.showId, (counts.get(e.showId) ?? 0) + 1);
  return Array.from(counts)
    .flatMap(([id, n]) => {
      const show = shows.get(id);
      return show ? [{ show, episodes: n }] : [];
    })
    .sort((a, b) => b.episodes - a.episodes || a.show.title.localeCompare(b.show.title, "en"))
    .slice(0, TOP_SERIES);
}
