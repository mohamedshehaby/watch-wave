import { tmdbFetch } from "./client";
import { getMovieGenreMap, getTvGenreMap } from "./genres";
import { toPage as toMoviePage } from "./movies";
import { toPage as toTvPage } from "./series";
import type { RawMovieSummary, RawPaginated, RawTvSummary } from "./types.raw";
import {
  DEFAULT_DISCOVER_QUERY,
  type DiscoverQuery,
  type MediaType,
  type MovieSummary,
  type Paginated,
  type TvShowSummary,
} from "@/lib/types";

export interface DiscoverMovieParams extends DiscoverQuery {
  genreId?: number;
  keywordId?: number;
}

export interface DiscoverTvParams extends DiscoverQuery {
  genreId?: number;
  keywordId?: number;
  networkId?: number;
}

/** Vote floor sort=rating imposes so a single 10/10 vote cannot top the list. */
const RATING_SORT_VOTE_FLOOR = 200;
/** Vote floor a minRating filter imposes, for the same reason. */
const MIN_RATING_VOTE_FLOOR = 100;

/** TMDB with_status codes: 0 = Returning Series, 3 = Ended. */
const TV_STATUS_CODES = { returning: 0, ended: 3 } as const;

function today() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Pure DiscoverQuery -> TMDB /discover params mapper (spec §3.2).
 *
 * `sort=rating` and `minRating` both want a `vote_count.gte`; only one value
 * can be sent, so the larger (stricter) one wins.
 */
export function discoverParams(
  query: DiscoverQuery,
  mediaType: MediaType,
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

  return params;
}

export async function discoverMovies(
  params: DiscoverMovieParams = {},
): Promise<Paginated<MovieSummary>> {
  const { genreId, keywordId, ...query } = params;
  const [genres, raw] = await Promise.all([
    getMovieGenreMap(),
    tmdbFetch<RawPaginated<RawMovieSummary>>("/discover/movie", {
      ...discoverParams(query, "movie"),
      with_genres: genreId,
      with_keywords: keywordId,
    }),
  ]);
  return toMoviePage(raw, genres);
}

export async function discoverTvShows(
  params: DiscoverTvParams = {},
): Promise<Paginated<TvShowSummary>> {
  const { genreId, keywordId, networkId, ...query } = params;
  const [genres, raw] = await Promise.all([
    getTvGenreMap(),
    tmdbFetch<RawPaginated<RawTvSummary>>("/discover/tv", {
      ...discoverParams(query, "tv"),
      with_genres: genreId,
      with_keywords: keywordId,
      with_networks: networkId,
    }),
  ]);
  return toTvPage(raw, genres);
}
