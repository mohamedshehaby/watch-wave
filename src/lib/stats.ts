import { intlLocale } from "@/i18n/format";
import type { Locale } from "@/i18n/routing";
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
export type RatingRow = { mediaType: string; tmdbId: number; title: string; posterPath: string | null; value: number };
/**
 * One period's rows: WATCHED statuses newest first, every rating's value, the newest TOP_RATED ratings of
 * TOP_RATED_MIN or more (title and poster are read for those only), and the favorites count.
 */
export type StatsRows = {
  watched: WatchedRow[];
  episodes: EpisodeRow[];
  ratings: number[];
  topRated: RatingRow[];
  favorites: number;
};

export type FetchPlan = {
  movies: number[];
  shows: number[];
  seasons: { showId: number; seasonNumber: number }[];
  /** Movies and shows (started or finished) in the period, before the caps. */
  totals: { movies: number; shows: number };
};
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
  /** TMDB returned the title without any runtime. */
  missingMovies: number;
  missingEpisodes: number;
  /** A lookup failed (or there was nothing fetched to estimate from), so the row is not counted. */
  failedMovies: number;
  failedEpisodes: number;
};

// No sentence is built here: the rules return numbers and kinds, and the stats components turn them into
// messages (src/lib must not import next-intl).
export const formatCount = (n: number, locale: Locale) => new Intl.NumberFormat(intlLocale(locale)).format(n);
/** "a", "a and b", "a, b and c" (English keeps its wording without a serial comma); Arabic through `Intl`. */
export const joinAnd = (items: string[], locale: Locale) => {
  if (items.length < 2) return items[0] ?? "";
  if (locale !== "en") return new Intl.ListFormat(intlLocale(locale), { type: "conjunction" }).format(items);
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
};
/** The name of month 0-11, in UTC so the server's time zone never shifts it. */
export const monthName = (month: number, locale: Locale, width: "long" | "short" | "narrow" = "long") =>
  new Date(Date.UTC(2024, month, 1)).toLocaleDateString(intlLocale(locale), { month: width, timeZone: "UTC" });
const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);
const positive = (minutes: number | null | undefined) => (minutes && minutes > 0 ? minutes : null);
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

/** /history's year select: all time is the route's default, so only a year is in the URL. */
export function nextHistoryHref(key: string): string {
  const year = Number(key);
  return Number.isInteger(year) ? paths.history({ year }) : paths.history();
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

/**
 * Each title counts once per genre; ranked by title count, ties by name; past TOP_GENRES folded into one
 * last row marked `other` (its `name` is only a key: the component shows its own translated word).
 */
export function rankGenres(titles: string[][]): { name: string; count: number; other?: true }[] {
  const counts = new Map<string, number>();
  for (const genres of titles) for (const g of Array.from(new Set(genres))) counts.set(g, (counts.get(g) ?? 0) + 1);
  const ranked = Array.from(counts)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "en"));
  if (ranked.length <= TOP_GENRES) return ranked;
  // Like every row, "Other" counts titles: one with two genres past the top counts once.
  const top = new Set(ranked.slice(0, TOP_GENRES).map((g) => g.name));
  const other = titles.filter((genres) => genres.some((g) => !top.has(g))).length;
  return [...ranked.slice(0, TOP_GENRES), { name: "Other", count: other, other: true }];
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
  const allMovies = rows.watched.filter(isMovie);
  const movies = allMovies.slice(0, MAX_MOVIES).map((m) => m.tmdbId);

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
  return {
    movies,
    shows,
    seasons: seasons.slice(0, MAX_SEASON_FETCHES),
    totals: { movies: allMovies.length, shows: activity.size },
  };
}

/** How many movies and series the TMDB-backed sections are based on, when a cap left titles out. */
export type CapNote = { movies: number | null; shows: number | null };

/** The caps that left titles out ("Based on your 200 most recent movies and 60 most recent series."), else null. */
export function capNote(plan: FetchPlan, seriesOnly = false): CapNote | null {
  const movies = !seriesOnly && plan.totals.movies > plan.movies.length ? plan.movies.length : null;
  const shows = plan.totals.shows > plan.shows.length ? plan.shows.length : null;
  return movies === null && shows === null ? null : { movies, shows };
}

/**
 * Minutes watched, and how each row was counted.
 * - Movies: TMDB runtime; past the cap, the mean of the fetched runtimes.
 * - Episodes: the episode's own runtime; else its show's (the mean of the show's fetched seasons, else its
 *   episodeRunTime); a show past the cap, or one none of whose seasons fit the season budget, takes the mean
 *   of the fetched shows. Those are estimates.
 * - "missing" only when TMDB returned the title without any runtime; a failed lookup (or nothing fetched to
 *   estimate from) is "failed", never "missing".
 * Finished series add nothing: episodes are the only source of series hours.
 */
export function computeHours(rows: StatsRows, plan: FetchPlan, fetched: Fetched): Hours {
  const out: Hours = {
    minutes: 0, movies: plan.totals.movies, episodes: rows.episodes.length,
    estimatedMovies: 0, estimatedEpisodes: 0, missingMovies: 0, missingEpisodes: 0, failedMovies: 0, failedEpisodes: 0,
  };

  const known: number[] = [];
  for (const id of plan.movies) {
    const movie = fetched.movies.get(id);
    const runtime = positive(movie?.runtime);
    if (runtime) known.push(runtime);
    else if (movie) out.missingMovies++;
    else out.failedMovies++;
  }
  out.minutes = known.reduce((a, b) => a + b, 0);
  const rest = out.movies - plan.movies.length;
  const movieMean = mean(known);
  if (rest > 0 && movieMean) {
    out.minutes += rest * movieMean;
    out.estimatedMovies = rest;
  } else if (rest > 0) out.failedMovies += rest;

  // Per show with planned seasons: the runtimes those seasons returned, and whether any of them failed.
  const seasonsOf = new Map<number, { runtimes: number[]; failed: boolean }>();
  for (const { showId, seasonNumber } of plan.seasons) {
    const entry = seasonsOf.get(showId) ?? { runtimes: [], failed: false };
    const season = fetched.seasons.get(seasonKey(showId, seasonNumber));
    if (!season) entry.failed = true;
    for (const e of season ?? []) {
      const runtime = positive(e.runtime);
      if (runtime) entry.runtimes.push(runtime);
    }
    seasonsOf.set(showId, entry);
  }
  const showRuntime = new Map(
    plan.shows.map((id) => [id, mean(seasonsOf.get(id)?.runtimes ?? []) ?? positive(fetched.shows.get(id)?.episodeRunTime)]),
  );
  const fetchedShowsMean = mean(Array.from(showRuntime.values()).filter((m): m is number => m !== null));

  for (const e of rows.episodes) {
    const own = positive(
      fetched.seasons.get(seasonKey(e.showId, e.seasonNumber))?.find((x) => x.episodeNumber === e.episodeNumber)?.runtime,
    );
    if (own) {
      out.minutes += own;
      continue;
    }
    const seasons = seasonsOf.get(e.showId);
    // No planned season (past the show cap, or the season budget ran out): the fetched shows' mean.
    const estimate = showRuntime.get(e.showId) ?? (seasons ? null : fetchedShowsMean);
    if (estimate) {
      out.minutes += estimate;
      out.estimatedEpisodes++;
    } else if (seasons && !seasons.failed && fetched.shows.has(e.showId)) out.missingEpisodes++;
    else out.failedEpisodes++;
  }
  return out;
}

export type NotCounted = { movies: number; episodes: number };
/**
 * Why the hours are not exact, as numbers for the component's messages. `estimate` and `failed` explain the
 * "~"; `missing` (TMDB returned the title without any runtime) only joins them in the muted line.
 */
export type HoursNotes = {
  /** Rows counted with an average runtime, out of all the period's rows of that kind. */
  estimate: { episodes: number; ofEpisodes: number; movies: number; ofMovies: number } | null;
  failed: NotCounted | null;
  missing: NotCounted | null;
};

const notCounted = (movies: number, episodes: number): NotCounted | null =>
  movies + episodes > 0 ? { movies, episodes } : null;

export function hoursNotes(h: Hours): HoursNotes {
  return {
    estimate:
      h.estimatedEpisodes + h.estimatedMovies > 0
        ? { episodes: h.estimatedEpisodes, ofEpisodes: h.episodes, movies: h.estimatedMovies, ofMovies: h.movies }
        : null,
    failed: notCounted(h.failedMovies, h.failedEpisodes),
    missing: notCounted(h.missingMovies, h.missingEpisodes),
  };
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
