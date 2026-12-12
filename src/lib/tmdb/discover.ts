import { tmdbFetch } from "./client";
import { getMovieGenreMap, getTvGenreMap } from "./genres";
import { toPage as toMoviePage } from "./movies";
import { toPage as toTvPage } from "./series";
import type { RawMovieSummary, RawPaginated, RawTvSummary } from "./types.raw";
import type { WatchPrefs } from "@/lib/whereToWatch";
import {
  DEFAULT_DISCOVER_QUERY,
  type DiscoverQuery,
  type MediaType,
  type MovieSummary,
  type Paginated,
  type TvShowSummary,
} from "@/lib/types";

export interface DiscoverMovieParams extends DiscoverQuery {
  /** One genre, or several: any of them (TMDB's `|`). */
  genreId?: number | number[];
  keywordId?: number;
  /** The viewer's resolved country and services (never read from the URL). */
  watch?: WatchPrefs;
}

export interface DiscoverTvParams extends DiscoverQuery {
  /** One genre, or several: any of them (TMDB's `|`). */
  genreId?: number | number[];
  keywordId?: number;
  networkId?: number;
  /** The viewer's resolved country and services (never read from the URL). */
  watch?: WatchPrefs;
}

/** Vote floor sort=rating imposes so a single 10/10 vote cannot top the list. */
const RATING_SORT_VOTE_FLOOR = 200;
/** Vote floor a minRating filter imposes, for the same reason. */
const MIN_RATING_VOTE_FLOOR = 100;

/** TMDB with_status codes: 0 = Returning Series, 3 = Ended. */
const TV_STATUS_CODES = { returning: 0, ended: 3 } as const;

/** "On my services" = included with a subscription, or free with or without ads; rent and buy never count. */
const SERVICE_MONETIZATION = "flatrate|free|ads";

const anyOf = (genreId?: number | number[]) => (Array.isArray(genreId) ? genreId.join("|") : genreId);

function today() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Pure DiscoverQuery -> TMDB /discover params mapper (spec §3.2).
 *
 * `sort=rating` and `minRating` both want a `vote_count.gte`; only one value
 * can be sent, so the larger (stricter) one wins. `query.services` is only a
 * flag: the caller resolves it to the viewer's `watch` (or nothing).
 */
export function discoverParams(
  query: DiscoverQuery,
  mediaType: MediaType,
  watch?: WatchPrefs,
): Record<string, string | number | undefined> {
  const isMovie = mediaType === "movie";
  const sort = query.sort ?? DEFAULT_DISCOVER_QUERY.sort;
  const params: Record<string, string | number | undefined> = {
    include_adult: "false",
    page: query.page ?? DEFAULT_DISCOVER_QUERY.page,
  };
  let voteCountFloor: number | undefined;

  if (sort === "rating") {
    params.sort_by = "vote_average.desc";
    voteCountFloor = RATING_SORT_VOTE_FLOOR;
  } else if (sort === "newest") {
    params.sort_by = isMovie ? "primary_release_date.desc" : "first_air_date.desc";
    params[isMovie ? "primary_release_date.lte" : "first_air_date.lte"] = today();
  } else {
    params.sort_by = "popularity.desc";
  }

  if (query.year) params[isMovie ? "primary_release_year" : "first_air_date_year"] = query.year;

  if (query.minRating) {
    params["vote_average.gte"] = query.minRating;
    voteCountFloor = Math.max(voteCountFloor ?? 0, MIN_RATING_VOTE_FLOOR);
  }

  if (query.language) params.with_original_language = query.language;

  if (!isMovie && query.status) params.with_status = TV_STATUS_CODES[query.status];

  if (voteCountFloor !== undefined) params["vote_count.gte"] = voteCountFloor;

  if (watch) {
    params.watch_region = watch.region;
    // Sorted so users with the same services share one cached /discover URL.
    params.with_watch_providers = [...watch.providerIds].sort((a, b) => a - b).join("|");
    params.with_watch_monetization_types = SERVICE_MONETIZATION;
  }

  return params;
}

export async function discoverMovies(
  params: DiscoverMovieParams = {},
): Promise<Paginated<MovieSummary>> {
  const { genreId, keywordId, watch, ...query } = params;
  const [genres, raw] = await Promise.all([
    getMovieGenreMap(),
    tmdbFetch<RawPaginated<RawMovieSummary>>("/discover/movie", {
      ...discoverParams(query, "movie", watch),
      with_genres: anyOf(genreId),
      with_keywords: keywordId,
    }),
  ]);
  return toMoviePage(raw, genres);
}

export async function discoverTvShows(
  params: DiscoverTvParams = {},
): Promise<Paginated<TvShowSummary>> {
  const { genreId, keywordId, networkId, watch, ...query } = params;
  const [genres, raw] = await Promise.all([
    getTvGenreMap(),
    tmdbFetch<RawPaginated<RawTvSummary>>("/discover/tv", {
      ...discoverParams(query, "tv", watch),
      with_genres: anyOf(genreId),
      with_keywords: keywordId,
      with_networks: networkId,
    }),
  ]);
  return toTvPage(raw, genres);
}
