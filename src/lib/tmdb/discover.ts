import { tmdbFetch } from "./client";
import { getMovieGenreMap, getTvGenreMap, type GenreMap } from "./genres";
import { mapMovieSummary } from "./movies";
import { mapTvShowSummary } from "./series";
import type { RawMovieSummary, RawPaginated, RawTvSummary } from "./types.raw";
import type { MovieSummary, Paginated, TvShowSummary } from "@/lib/types";

/** TMDB /discover defaults for genre browse: highest popularity first, no adult titles. */
const DISCOVER_PARAMS = { sort_by: "popularity.desc", include_adult: "false" } as const;

function toMoviePage(raw: RawPaginated<RawMovieSummary>, genres: GenreMap): Paginated<MovieSummary> {
  return {
    items: raw.results.map((r) => mapMovieSummary(r, genres)),
    page: raw.page,
    totalPages: raw.total_pages,
    totalResults: raw.total_results,
  };
}

function toTvPage(raw: RawPaginated<RawTvSummary>, genres: GenreMap): Paginated<TvShowSummary> {
  return {
    items: raw.results.map((r) => mapTvShowSummary(r, genres)),
    page: raw.page,
    totalPages: raw.total_pages,
    totalResults: raw.total_results,
  };
}

export async function discoverMovies({
  genreId,
  page = 1,
}: {
  genreId: number;
  page?: number;
}): Promise<Paginated<MovieSummary>> {
  const [genres, raw] = await Promise.all([
    getMovieGenreMap(),
    tmdbFetch<RawPaginated<RawMovieSummary>>("/discover/movie", {
      ...DISCOVER_PARAMS,
      with_genres: genreId,
      page,
    }),
  ]);
  return toMoviePage(raw, genres);
}

export async function discoverTvShows({
  genreId,
  page = 1,
}: {
  genreId: number;
  page?: number;
}): Promise<Paginated<TvShowSummary>> {
  const [genres, raw] = await Promise.all([
    getTvGenreMap(),
    tmdbFetch<RawPaginated<RawTvSummary>>("/discover/tv", {
      ...DISCOVER_PARAMS,
      with_genres: genreId,
      page,
    }),
  ]);
  return toTvPage(raw, genres);
}
