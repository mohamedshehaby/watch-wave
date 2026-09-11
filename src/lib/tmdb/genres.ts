import { cache } from "react";
import { tmdbFetch } from "./client";
import type { RawGenreList } from "./types.raw";

export type GenreMap = ReadonlyMap<number, string>;

function toMap(list: RawGenreList): GenreMap {
  return new Map(list.genres.map((g) => [g.id, g.name]));
}

// React cache() dedupes within a request; fetch's data cache (24h revalidate in
// tmdbFetch) dedupes across requests. unstable_cache is not used because Next 16
// steers away from it and fetch caching already gives the same behavior here.
export const getMovieGenreMap = cache(
  async (): Promise<GenreMap> => toMap(await tmdbFetch<RawGenreList>("/genre/movie/list")),
);

export const getTvGenreMap = cache(
  async (): Promise<GenreMap> => toMap(await tmdbFetch<RawGenreList>("/genre/tv/list")),
);

/** Resolve genre ids to names, dropping unknown ids, capped at `limit`. */
export function genreNames(ids: number[], map: GenreMap, limit = 3): string[] {
  return ids
    .map((id) => map.get(id))
    .filter((n): n is string => Boolean(n))
    .slice(0, limit);
}
