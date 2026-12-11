import { cache } from "react";
import { tmdbFetch } from "./client";
import type { RawGenreList } from "./types.raw";
import type { Genre } from "@/lib/types";

export type GenreMap = ReadonlyMap<number, string>;

function toMap(list: RawGenreList): GenreMap {
  return new Map(list.genres.map((g) => [g.id, g.name]));
}

// React cache() dedupes within a request; fetch's data cache (24h revalidate in
// tmdbFetch) dedupes across requests. unstable_cache is not used because Next 16
// steers away from it and fetch caching already gives the same behavior here.
//
// `language` is only for callers without a page (a route handler or server action that was told
// the visitor's locale): everything else leaves it out and gets the language of the page.
export const getMovieGenreMap = cache(
  async (language?: string): Promise<GenreMap> => toMap(await tmdbFetch<RawGenreList>("/genre/movie/list", { language })),
);

export const getTvGenreMap = cache(
  async (language?: string): Promise<GenreMap> => toMap(await tmdbFetch<RawGenreList>("/genre/tv/list", { language })),
);

/** Resolve genre ids to names, dropping unknown ids, capped at `limit`. */
export function genreNames(ids: number[], map: GenreMap, limit = 3): string[] {
  return ids
    .map((id) => map.get(id))
    .filter((n): n is string => Boolean(n))
    .slice(0, limit);
}

// --- genre browse ---

/**
 * List form of the genre catalogue (id + name), for genre-browse pages and
 * chip links. `RawGenre` and `Genre` already share the same `{ id, name }`
 * shape, so the fetched list is returned as-is, just typed as the domain
 * type instead of the raw one.
 */
export const getMovieGenres = cache(
  async (): Promise<Genre[]> => (await tmdbFetch<RawGenreList>("/genre/movie/list")).genres,
);

export const getTvGenres = cache(
  async (): Promise<Genre[]> => (await tmdbFetch<RawGenreList>("/genre/tv/list")).genres,
);

/**
 * Case-insensitive lookup of a genre id by its display name. Needed because
 * `MediaSummary.genres` (on `MovieDetails`/`TvShowDetails`) stores resolved
 * genre *names*, not ids, so a genre chip has to resolve back to an id
 * before it can link anywhere.
 */
export function genreIdByName(name: string, genres: Genre[]): number | undefined {
  return genres.find((g) => g.name.toLowerCase() === name.toLowerCase())?.id;
}
