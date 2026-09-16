import { tmdbFetch } from "./client";
import { getMovieGenreMap, getTvGenreMap } from "./genres";
import { toPage as toMoviePage } from "./movies";
import { toPage as toTvPage } from "./series";
import type { RawMovieSummary, RawPaginated, RawTvSummary } from "./types.raw";
import type { MovieSummary, Paginated, TvShowSummary } from "@/lib/types";

/**
 * TMDB's "recommendations" is a different (collaborative-filtering) list from
 * "similar" (metadata overlap), which is why a detail page can usefully show
 * both. Either can legitimately come back empty.
 */
export async function getMovieRecommendations(
  id: string | number,
  page = 1,
): Promise<Paginated<MovieSummary>> {
  const [genres, raw] = await Promise.all([
    getMovieGenreMap(),
    tmdbFetch<RawPaginated<RawMovieSummary>>(`/movie/${id}/recommendations`, { page }),
  ]);
  return toMoviePage(raw, genres);
}

export async function getTvRecommendations(
  id: string | number,
  page = 1,
): Promise<Paginated<TvShowSummary>> {
  const [genres, raw] = await Promise.all([
    getTvGenreMap(),
    tmdbFetch<RawPaginated<RawTvSummary>>(`/tv/${id}/recommendations`, { page }),
  ]);
  return toTvPage(raw, genres);
}
