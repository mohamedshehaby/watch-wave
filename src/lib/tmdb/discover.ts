import { tmdbFetch } from "./client";
import { getMovieGenreMap, getTvGenreMap } from "./genres";
import { toPage as toMoviePage } from "./movies";
import { toPage as toTvPage } from "./series";
import type { RawMovieSummary, RawPaginated, RawTvSummary } from "./types.raw";
import type { MovieSummary, Paginated, TvShowSummary } from "@/lib/types";

/** TMDB /discover defaults for genre browse: highest popularity first, no adult titles. */
const DISCOVER_PARAMS = { sort_by: "popularity.desc", include_adult: "false" } as const;

// --- C: temporary until A merges ---
// Sub-project A owns the real filtered discover (spec §3.2: sort, year, minRating,
// language, status). C widens the two existing functions to exactly the subset of
// A's documented signature that its keyword and network views need —
// `keywordId` and `networkId` — and nothing else. `genreId` becomes optional for
// the same reason; GenreGridView still always passes it.
// ON MERGE: take A's version of this whole file and DELETE this block.
// KeywordView and NetworkView call `discoverMovies({ keywordId, page })` and
// `discoverTvShows({ keywordId | networkId, page })`, which A's signature accepts
// unchanged, so no call site needs editing.
export async function discoverMovies({
  genreId,
  keywordId,
  page = 1,
}: {
  genreId?: number;
  keywordId?: number;
  page?: number;
}): Promise<Paginated<MovieSummary>> {
  const [genres, raw] = await Promise.all([
    getMovieGenreMap(),
    tmdbFetch<RawPaginated<RawMovieSummary>>("/discover/movie", {
      ...DISCOVER_PARAMS,
      with_genres: genreId,
      with_keywords: keywordId,
      page,
    }),
  ]);
  return toMoviePage(raw, genres);
}

export async function discoverTvShows({
  genreId,
  keywordId,
  networkId,
  page = 1,
}: {
  genreId?: number;
  keywordId?: number;
  networkId?: number;
  page?: number;
}): Promise<Paginated<TvShowSummary>> {
  const [genres, raw] = await Promise.all([
    getTvGenreMap(),
    tmdbFetch<RawPaginated<RawTvSummary>>("/discover/tv", {
      ...DISCOVER_PARAMS,
      with_genres: genreId,
      with_keywords: keywordId,
      with_networks: networkId,
      page,
    }),
  ]);
  return toTvPage(raw, genres);
}
// --- end C temporary ---
